import { useCallback, useEffect, useRef, useState } from 'react'
import { get, onDisconnect, onValue, ref, remove, set, update } from 'firebase/database'
import { db } from './firebase'
import { encryptBuffer } from './crypto'

type OnSnapshot = (text: string) => void

export interface ShareFile {
  id: string
  name: string
  mime: string
  size: number
  data?: string // base64 for small RTDB fallback files
  r2Key?: string // Cloudflare R2 object key for files up to 250 MB
  encrypted?: boolean
  addedAt: number
}

export const MAX_FILE_BYTES = 250 * 1024 * 1024
export const MAX_ENCRYPTED_BYTES = 50 * 1024 * 1024
const RTDB_FALLBACK_BYTES = 4 * 1024 * 1024

export interface Room {
  code: string | null
  peers: number
  connected: boolean
  ready: boolean
  error: string | null
  enabled: boolean
  files: Record<string, ShareFile>
  create: () => Promise<string | false>
  join: (raw: string) => Promise<boolean>
  leave: () => void
  publish: (text: string) => void
  addFile: (file: File, password?: string) => Promise<string | null>
  removeFile: (id: string) => void
  markTyping: () => void
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I/O/0/1
const CODE_LENGTH = 6
const TYPING_GRACE_MS = 1200
// Share TTL in hours. Defaults to 12; override with VITE_SHARE_TTL_HOURS in
// .env.local (Vite inlines it at build time, so a redeploy is needed to
// change it in production).
export const DEFAULT_TTL_HOURS = 12
const envTtl = Number(import.meta.env.VITE_SHARE_TTL_HOURS)
export const ROOM_TTL_HOURS = Number.isFinite(envTtl) && envTtl > 0 ? envTtl : DEFAULT_TTL_HOURS
const ROOM_TTL_MS = ROOM_TTL_HOURS * 60 * 60 * 1000

function makeCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH)
  crypto.getRandomValues(bytes)
  let out = ''
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length]
  return out
}

const isValidCode = (c: string | null | undefined): boolean => /^[A-Z2-9]{6}$/.test(c ?? '')

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = reader.result as string
      resolve(url.slice(url.indexOf(',') + 1)) // strip the data: prefix
    }
    reader.onerror = () => reject(new Error('Could not read file'))
    reader.readAsDataURL(file)
  })
}

/**
 * Live-syncs a note to a Firebase Realtime Database room.
 *
 * Conflict policy is last-write-wins per field, with two guards:
 *  - an incoming snapshot is skipped while the local user is mid-keystroke, so
 *    typing is never yanked out from under you;
 *  - nothing is published until the first snapshot for the current room has
 *    arrived, so joining on a slow connection can't clobber the remote note.
 *
 * @param onSnapshot called when remote text should replace what the editor holds.
 */
export function useRoom(onSnapshot: OnSnapshot): Room {
  const [code, setCode] = useState<string | null>(() => {
    const fromUrl = new URLSearchParams(location.search).get('room')
    return isValidCode(fromUrl) ? fromUrl : null
  })
  const [peers, setPeers] = useState<number>(0)
  const [connected, setConnected] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [files, setFiles] = useState<Record<string, ShareFile>>({})

  const codeRef = useRef<string | null>(code)
  const loadedRef = useRef(false) // first snapshot for this room has arrived
  const lastPushedRef = useRef('')
  const typingUntilRef = useRef(0)
  const onSnapshotRef = useRef(onSnapshot)

  useEffect(() => {
    onSnapshotRef.current = onSnapshot
  })

  // a room change resets sync state, never the editor
  useEffect(() => {
    codeRef.current = code
    loadedRef.current = false
    lastPushedRef.current = ''
  }, [code])

  // `ready` is reset by the events that change rooms (below) rather than in an
  // effect, so it doesn't force a second render pass on every room switch

  const markTyping = useCallback(() => {
    typingUntilRef.current = Date.now() + TYPING_GRACE_MS
  }, [])

  // --- remote text ----------------------------------------------------------
  useEffect(() => {
    if (!db || !code) return
    const textRef = ref(db, `rooms/${code}/text`)

    return onValue(
      textRef,
      (snap) => {
        setConnected(true)
        setError(null)
        loadedRef.current = true
        setReady(true)
        const incoming = snap.val()
        if (incoming === null) return // empty/new room: keep local
        lastPushedRef.current = incoming
        if (Date.now() < typingUntilRef.current) return
        onSnapshotRef.current(incoming)
      },
      (err) => {
        setError(err.message)
        setConnected(false)
      },
    )
  }, [code])

  // --- presence -------------------------------------------------------------
  useEffect(() => {
    if (!db || !code) return
    const joinedAt = Date.now()
    const peerId = crypto.randomUUID()
    const peerRef = ref(db, `rooms/${code}/peers/${peerId}`)

    set(peerRef, { joinedAt }).catch((e) => setError(e.message))
    onDisconnect(peerRef)
      .remove()
      .catch(() => {})
    set(ref(db, `rooms/${code}/expiresAt`), Date.now() + ROOM_TTL_MS).catch(() => {})

    // count only peers that joined after this tab opened, so a peer left behind
    // by a crashed tab doesn't show up as a phantom person
    const unsub = onValue(
      ref(db, `rooms/${code}/peers`),
      (snap) => {
        const all = (snap.val() ?? {}) as Record<string, { joinedAt?: number }>
        setPeers(
          Object.values(all).filter((p) => p.joinedAt !== undefined && p.joinedAt > joinedAt)
            .length,
        )
      },
      () => {},
    )

    return () => {
      unsub()
      remove(peerRef).catch(() => {})
    }
  }, [code])

  // --- push local edits -----------------------------------------------------
  const publish = useCallback((text: string) => {
    if (!db || !codeRef.current || !loadedRef.current) return
    if (text === lastPushedRef.current) return
    lastPushedRef.current = text
    update(ref(db, `rooms/${codeRef.current}`), { text, updatedAt: Date.now() }).catch((e) =>
      setError(e.message),
    )
  }, [])

  // --- shared files -----------------------------------------------------------
  useEffect(() => {
    setFiles({})
    if (!db || !code) return
    return onValue(
      ref(db, `rooms/${code}/files`),
      (snap) => {
        // a null snapshot means *no* files left (e.g. the last one was
        // removed) — it must clear the list, not skip the update
        const val = snap.val() as Record<string, Partial<ShareFile>> | null
        const next: Record<string, ShareFile> = {}
        for (const [id, f] of Object.entries(val ?? {})) {
          if (f?.data || f?.r2Key) next[id] = f as unknown as ShareFile // skip malformed entries
        }
        setFiles(next)
      },
      () => {},
    )
  }, [code])

  const addFile = useCallback(async (file: File, password?: string): Promise<string | null> => {
    const c = codeRef.current
    if (!db || !c) {
      setError('Start a share to attach files')
      return null
    }
    const cleanPass = password?.trim() || ''
    if (cleanPass && file.size > MAX_ENCRYPTED_BYTES) {
      setError('Password-locked files must be under 50 MB')
      return null
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('Files must be under 250 MB — use Local Drop (P2P) for larger files')
      return null
    }
    setError(null)
    const id = crypto.randomUUID()
    try {
      let body: BodyInit = file
      let contentType = file.type || 'application/octet-stream'
      if (cleanPass) {
        const buf = await file.arrayBuffer()
        const enc = await encryptBuffer(buf, cleanPass)
        body = enc as unknown as BodyInit
        contentType = 'application/octet-stream'
      }

      const qs = new URLSearchParams({
        name: file.name.slice(0, 200),
        encrypted: cleanPass ? '1' : '0',
      })
      const apiBase =
        typeof window !== 'undefined' &&
        (location.protocol === 'capacitor:' || (location.hostname === 'localhost' && !import.meta.env.DEV))
          ? 'https://sharefy.online'
          : ''
      const res = await fetch(`${apiBase}/api/upload?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body,
      })

      if (res.ok) {
        const uploaded = (await res.json()) as { id: string }
        await set(ref(db, `rooms/${c}/files/${id}`), {
          id,
          name: file.name.slice(0, 200),
          mime: file.type || 'application/octet-stream',
          size: file.size,
          r2Key: uploaded.id,
          encrypted: !!cleanPass,
          addedAt: Date.now(),
        })
        return id
      }

      // If R2 endpoint isn't available (e.g. local Vite dev) and file <= 4 MB & unencrypted, fallback to RTDB
      if (!cleanPass && file.size <= RTDB_FALLBACK_BYTES) {
        const data = await fileToBase64(file)
        await set(ref(db, `rooms/${c}/files/${id}`), {
          id,
          name: file.name.slice(0, 200),
          mime: file.type || 'application/octet-stream',
          size: file.size,
          data,
          addedAt: Date.now(),
        })
        return id
      }

      const errBody = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(errBody.error || 'Upload failed')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
      return null
    }
  }, [db])

  const removeFile = useCallback(
    (id: string) => {
      const c = codeRef.current
      if (!db || !c) return
      remove(ref(db, `rooms/${c}/files/${id}`)).catch((e) => setError(e.message))
    },
    [db],
  )

  // --- create / join / leave ------------------------------------------------
  const create = useCallback(async (): Promise<string | false> => {
    if (!db) {
      setError('Firebase is not configured')
      return false
    }
    let next = makeCode()
    if ((await get(ref(db, `rooms/${next}`)).catch(() => null))?.exists()) next = makeCode()
    setError(null)
    setReady(false)
    setCode(next)
    return next
  }, [])

  const join = useCallback(async (raw: string): Promise<boolean> => {
    const next = raw.trim().toUpperCase()
    if (!isValidCode(next)) {
      setError('Link codes are 6 letters or digits')
      return false
    }
    if (!db) {
      setError('Firebase is not configured')
      return false
    }
    // only join rooms that exist — a typo shouldn't silently open an empty one
    const snap = await get(ref(db, `rooms/${next}`)).catch(() => null)
    if (!snap?.exists()) {
      setError(`No note found for ${next}`)
      return false
    }
    setError(null)
    setReady(false)
    setCode(next)
    return true
  }, [])

  const leave = useCallback(() => {
    setCode(null)
    setPeers(0)
    setConnected(false)
    setReady(false)
    setFiles({})
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', `${url.pathname}${url.hash}`)
  }, [])

  // keep ?room= in the address bar so a refresh rejoins the same note
  useEffect(() => {
    if (!code) return
    const url = new URL(location.href)
    url.searchParams.set('room', code)
    history.replaceState(null, '', url)
  }, [code])

  return {
    code,
    peers,
    connected,
    ready,
    error,
    enabled: Boolean(db),
    files,
    create,
    join,
    leave,
    publish,
    addFile,
    removeFile,
    markTyping,
  }
}
