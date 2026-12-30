import { Dispatch, FormEvent, SetStateAction, useEffect, useRef, useState } from 'react'
import { get, onChildAdded, onDisconnect, onValue, push, ref, remove, set } from 'firebase/database'
import { db } from './firebase'

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

const CHUNK_SIZE = 64 * 1024 // 64 KB WebRTC SCTP chunks
const READ_BATCH = 1024 * 1024 // Read 1 MB from disk per async I/O call
const BUFFER_LIMIT = 4 * 1024 * 1024 // 4 MB SCTP send buffer high-water mark

function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

type ReceivedFile = {
  id: string
  name: string
  size: number
  mime: string
  url: string
}

export default function LocalDrop({
  dark,
  setDark,
  onBack,
  embedded = false,
}: {
  dark: boolean
  setDark: Dispatch<SetStateAction<boolean>>
  onBack: () => void
  embedded?: boolean
}) {
  const [copiedPin, setCopiedPin] = useState(false)
  const [mode, setMode] = useState<'send' | 'receive'>('send')
  const [code, setCode] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [status, setStatus] = useState<'idle' | 'waiting' | 'connecting' | 'connected' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null)
  const [receivedFiles, setReceivedFiles] = useState<ReceivedFile[]>([])
  const [sentFiles, setSentFiles] = useState<{ id: string; name: string; size: number }[]>([])
  const [messages, setMessages] = useState<{ from: 'me' | 'peer'; text: string }[]>([])
  const [msgInput, setMsgInput] = useState('')

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const unsubRefs = useRef<(() => void)[]>([])
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Incoming file assembly state
  const incomingMeta = useRef<{ name: string; size: number; mime: string } | null>(null)
  const incomingChunks = useRef<Uint8Array[]>([])
  const incomingBytes = useRef(0)
  const lastRecvPct = useRef(-1)
  const hostCodeRef = useRef<string | null>(null)

  const resetSessionState = () => {
    setSentFiles([])
    setReceivedFiles((prev) => {
      prev.forEach((f) => URL.revokeObjectURL(f.url))
      return []
    })
    setMessages([])
    setMsgInput('')
    setProgress(null)
    incomingMeta.current = null
    incomingChunks.current = []
    incomingBytes.current = 0
    lastRecvPct.current = -1
  }

  const cleanup = () => {
    if (hostCodeRef.current && db) {
      void set(ref(db, `localdrop/${hostCodeRef.current}/active`), false).catch(() => {})
      hostCodeRef.current = null
    }
    unsubRefs.current.forEach((u) => u())
    unsubRefs.current = []
    dcRef.current?.close()
    dcRef.current = null
    pcRef.current?.close()
    pcRef.current = null
  }

  useEffect(() => () => cleanup(), [])

  const wireDataChannel = (dc: RTCDataChannel) => {
    dc.binaryType = 'arraybuffer'
    dcRef.current = dc

    dc.onopen = () => {
      setStatus('connected')
      setError(null)
    }
    dc.onclose = () => {
      setStatus('idle')
    }
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data)
          if (msg.type === 'file-meta') {
            incomingMeta.current = { name: msg.name, size: msg.size, mime: msg.mime }
            incomingChunks.current = []
            incomingBytes.current = 0
            lastRecvPct.current = 0
            setProgress({ name: msg.name, pct: 0 })
          } else if (msg.type === 'file-end' && incomingMeta.current) {
            const meta = incomingMeta.current
            const blob = new Blob(incomingChunks.current as BlobPart[], {
              type: meta.mime || 'application/octet-stream',
            })
            const url = URL.createObjectURL(blob)
            setReceivedFiles((prev) => [
              { id: `${Date.now()}-${Math.random()}`, ...meta, url },
              ...prev,
            ])
            incomingMeta.current = null
            incomingChunks.current = []
            lastRecvPct.current = -1
            setProgress(null)
          } else if (msg.type === 'chat') {
            setMessages((prev) => [...prev, { from: 'peer', text: msg.text }])
          }
        } catch {
          // ignore malformed control message
        }
      } else if (ev.data instanceof ArrayBuffer && incomingMeta.current) {
        const chunk = new Uint8Array(ev.data)
        incomingChunks.current.push(chunk)
        incomingBytes.current += chunk.byteLength
        const pct = incomingMeta.current.size
          ? Math.min(100, Math.round((incomingBytes.current / incomingMeta.current.size) * 100))
          : 100
        if (pct !== lastRecvPct.current) {
          lastRecvPct.current = pct
          setProgress({ name: incomingMeta.current.name, pct })
        }
      }
    }
  }

  const startHost = async () => {
    if (!db) {
      setError('Firebase is not configured.')
      return
    }
    cleanup()
    resetSessionState()
    setError(null)
    setStatus('waiting')
    const roomCode = randomCode()
    hostCodeRef.current = roomCode
    setCode(roomCode)

    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
      pcRef.current = pc
      const dc = pc.createDataChannel('sharefy-drop', { ordered: true })
      wireDataChannel(dc)

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          setStatus('error')
          setError('Peer-to-peer connection failed. Try again or check network/firewall.')
        }
      }

      const roomRef = ref(db, `localdrop/${roomCode}`)
      await remove(roomRef).catch(() => {})

      pc.onicecandidate = (e) => {
        if (e.candidate && db) {
          void push(ref(db, `localdrop/${roomCode}/hostCandidates`), e.candidate.toJSON())
        }
      }

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      const activeRef = ref(db, `localdrop/${roomCode}/active`)
      await set(activeRef, true)
      void onDisconnect(activeRef).set(false)
      await set(ref(db, `localdrop/${roomCode}/offer`), {
        type: offer.type,
        sdp: offer.sdp,
        createdAt: Date.now(),
      })

      const pendingCands: RTCIceCandidateInit[] = []
      const unsubAnswer = onValue(ref(db, `localdrop/${roomCode}/answer`), async (snap) => {
        const val = snap.val()
        if (val && !pc.currentRemoteDescription) {
          setStatus('connecting')
          await pc.setRemoteDescription(new RTCSessionDescription(val))
          while (pendingCands.length > 0) {
            const c = pendingCands.shift()!
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {})
          }
        }
      })
      const unsubCands = onChildAdded(ref(db, `localdrop/${roomCode}/guestCandidates`), (snap) => {
        const cand = snap.val()
        if (!cand) return
        if (pc.currentRemoteDescription) {
          void pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {})
        } else {
          pendingCands.push(cand)
        }
      })
      unsubRefs.current.push(unsubAnswer, unsubCands)
    } catch (err: unknown) {
      setStatus('error')
      setError(err instanceof Error ? err.message : 'Failed to start Local Drop.')
    }
  }

  const joinPeer = async (e: FormEvent) => {
    e.preventDefault()
    if (!db) {
      setError('Firebase is not configured.')
      return
    }
    const target = joinCode.trim().toUpperCase()
    if (target.length !== 6) return

    cleanup()
    resetSessionState()
    setError(null)
    setStatus('connecting')
    setCode(target)

    try {
      const roomSnap = await get(ref(db, `localdrop/${target}`))
      const roomVal = roomSnap.val() as {
        active?: boolean
        offer?: { type: RTCSdpType; sdp: string }
      } | null
      if (!roomSnap.exists() || !roomVal?.offer || roomVal.active !== true) {
        setStatus('error')
        setError(`Room ${target} does not exist or has expired.`)
        return
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
      pcRef.current = pc
      const connectTimer = setTimeout(() => {
        if (dcRef.current?.readyState !== 'open') {
          pc.close()
          setStatus('error')
          setError(`Could not reach sender for ${target} — make sure the sender tab is still open.`)
        }
      }, 15000)
      unsubRefs.current.push(() => clearTimeout(connectTimer))

      pc.ondatachannel = (ev) => {
        clearTimeout(connectTimer)
        wireDataChannel(ev.channel)
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          clearTimeout(connectTimer)
          setStatus('error')
          setError('Peer-to-peer connection failed. Try again or check network/firewall.')
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && db) {
          void push(ref(db, `localdrop/${target}/guestCandidates`), ev.candidate.toJSON())
        }
      }

      await pc.setRemoteDescription(new RTCSessionDescription(roomVal.offer))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      await set(ref(db, `localdrop/${target}/answer`), {
        type: answer.type,
        sdp: answer.sdp,
      })

      const unsubCands = onChildAdded(ref(db, `localdrop/${target}/hostCandidates`), (snap) => {
        const cand = snap.val()
        if (cand) void pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {})
      })
      unsubRefs.current.push(unsubCands)
    } catch (err: unknown) {
      setStatus('error')
      setError(err instanceof Error ? err.message : 'Failed to connect.')
    }
  }

  const waitForBufferDrain = (dc: RTCDataChannel) =>
    new Promise<void>((resolve) => {
      if (dc.bufferedAmount <= BUFFER_LIMIT / 2 || dc.readyState !== 'open') {
        resolve()
        return
      }
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        dc.onbufferedamountlow = null
        clearTimeout(timer)
        resolve()
      }
      dc.bufferedAmountLowThreshold = BUFFER_LIMIT / 4
      dc.onbufferedamountlow = done
      const timer = setTimeout(done, 50)
    })

  const sendFile = async (file: File) => {
    const dc = dcRef.current
    if (!dc || dc.readyState !== 'open') return

    dc.send(JSON.stringify({ type: 'file-meta', name: file.name, size: file.size, mime: file.type }))
    let offset = 0
    let lastPct = 0
    setProgress({ name: file.name, pct: 0 })

    while (offset < file.size) {
      const batchEnd = Math.min(file.size, offset + READ_BATCH)
      const batchBuf = await file.slice(offset, batchEnd).arrayBuffer()
      let pos = 0

      while (pos < batchBuf.byteLength) {
        if (dc.bufferedAmount > BUFFER_LIMIT) {
          await waitForBufferDrain(dc)
        }
        if (dc.readyState !== 'open') return
        const end = Math.min(batchBuf.byteLength, pos + CHUNK_SIZE)
        const chunkLen = end - pos
        dc.send(new Uint8Array(batchBuf, pos, chunkLen))
        pos = end
        offset += chunkLen
        const pct = file.size ? Math.min(100, Math.round((offset / file.size) * 100)) : 100
        if (pct !== lastPct) {
          lastPct = pct
          setProgress({ name: file.name, pct })
        }
      }
    }
    dc.send(JSON.stringify({ type: 'file-end' }))
    setSentFiles((prev) => [{ id: `${Date.now()}-${Math.random()}`, name: file.name, size: file.size }, ...prev])
    setProgress(null)
  }

  const sendChat = (e: FormEvent) => {
    e.preventDefault()
    const dc = dcRef.current
    const txt = msgInput.trim()
    if (!dc || dc.readyState !== 'open' || !txt) return
    dc.send(JSON.stringify({ type: 'chat', text: txt }))
    setMessages((prev) => [...prev, { from: 'me', text: txt }])
    setMsgInput('')
  }

  return (
    <div className={embedded ? '' : 'min-h-dvh bg-zinc-100 dark:bg-zinc-950 transition-colors'}>
      {!embedded && (
        <nav className="sticky top-0 z-40 border-b border-zinc-200/70 bg-zinc-100/80 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/80">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5">
            <button
              onClick={onBack}
              className="sharefy-word text-[22px] leading-none font-bold text-violet-600 dark:text-violet-400"
            >
              Sharefy
            </button>
            <div className="flex items-center gap-3">
              <button
                onClick={onBack}
                className="text-[13px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition"
              >
                ← Back to Sharefy
              </button>
              <button
                onClick={() => setDark((d) => !d)}
                aria-label="Toggle theme"
                className="size-8 grid place-items-center rounded-lg text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition"
              >
                {dark ? '☀' : '☾'}
              </button>
            </div>
          </div>
        </nav>
      )}

      <main className={embedded ? 'mx-auto max-w-md px-4 py-5' : 'mx-auto max-w-2xl px-5 py-12'}>
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-[12px] font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            WebRTC Peer-to-Peer · Zero Server Load
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Local Drop
          </h1>
          <p className="mt-2 text-[14px] text-zinc-500 dark:text-zinc-400">
            Beam files of any size directly between devices. No 250 MB limit — data never touches the server.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => {
                cleanup()
                resetSessionState()
                setStatus('idle')
                setMode('send')
              }}
              className={`h-9 rounded-lg text-[13px] font-medium transition ${
                mode === 'send'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400'
              }`}
            >
              Send (Create PIN)
            </button>
            <button
              type="button"
              onClick={() => {
                cleanup()
                resetSessionState()
                setStatus('idle')
                setMode('receive')
              }}
              className={`h-9 rounded-lg text-[13px] font-medium transition ${
                mode === 'receive'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400'
              }`}
            >
              Receive (Enter PIN)
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-[13px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {status !== 'connected' ? (
            mode === 'send' ? (
              <div className="mt-6 text-center">
                {status === 'idle' ? (
                  <button
                    onClick={() => void startHost()}
                    className="h-11 px-6 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[14px] font-medium hover:from-violet-500 hover:to-indigo-500 transition"
                  >
                    Generate Pairing Code
                  </button>
                ) : (
                  <div>
                    <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                      Enter this code on the receiving device:
                    </p>
                    <div className="mt-2 font-mono text-3xl font-bold tracking-[0.25em] text-zinc-900 dark:text-zinc-50">
                      {code}
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(code).then(() => {
                            setCopiedPin(true)
                            setTimeout(() => setCopiedPin(false), 1800)
                          }).catch(() => {})
                        }}
                        className="h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 transition"
                      >
                        {copiedPin ? '✓ Copied PIN' : 'Copy PIN'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          cleanup()
                          setStatus('idle')
                        }}
                        className="h-8 rounded-lg px-3 text-[12px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition"
                      >
                        Cancel
                      </button>
                    </div>
                    <p className="mt-3 text-[12px] text-violet-600 dark:text-violet-400">
                      {status === 'waiting' ? 'Waiting for peer to connect…' : 'Connecting peer-to-peer…'}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={joinPeer} className="mt-6 flex flex-col items-center gap-3 sm:flex-row">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  placeholder="6-CHAR CODE"
                  className="h-11 w-full flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-4 text-center font-mono text-[16px] tracking-[0.2em] uppercase text-zinc-900 outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={joinCode.length !== 6 || status === 'connecting'}
                  className="h-11 w-full sm:w-auto px-6 rounded-xl bg-zinc-900 text-white text-[14px] font-medium hover:bg-zinc-800 disabled:opacity-40 dark:bg-white dark:text-zinc-900"
                >
                  {status === 'connecting' ? 'Connecting…' : 'Connect'}
                </button>
              </form>
            )
          ) : (
            <div className="mt-6 space-y-5">
              <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 px-4 py-2.5 text-[13px] text-emerald-700 dark:text-emerald-300">
                <span>● Connected P2P ({code})</span>
                <button
                  onClick={() => {
                    cleanup()
                    resetSessionState()
                    setCode('')
                    setStatus('idle')
                  }}
                  className="text-[12px] underline"
                >
                  Disconnect
                </button>
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const f = e.dataTransfer.files[0]
                  if (f) void sendFile(f)
                }}
                className="cursor-pointer rounded-xl border-2 border-dashed border-zinc-300 p-6 text-center hover:border-violet-500 dark:border-zinc-700 dark:hover:border-violet-400 transition"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void sendFile(f)
                  }}
                />
                <p className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
                  Click or drop any file to send P2P
                </p>
                <p className="mt-1 text-[12px] text-zinc-500">No size limit · Direct transfer</p>
              </div>

              {progress && (
                <div className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex justify-between text-[12px] text-zinc-600 dark:text-zinc-300">
                    <span className="truncate">{progress.name}</span>
                    <span>{progress.pct}%</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div className="h-full bg-violet-600 transition-all" style={{ width: `${progress.pct}%` }} />
                  </div>
                </div>
              )}

              {sentFiles.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[12px] font-medium text-zinc-500">Sent files</p>
                  {sentFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                          {f.name}
                        </p>
                        <p className="text-[11px] text-zinc-400">{formatBytes(f.size)}</p>
                      </div>
                      <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                        ✓ Sent
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {receivedFiles.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[12px] font-medium text-zinc-500">Received files</p>
                  {receivedFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                          {f.name}
                        </p>
                        <p className="text-[11px] text-zinc-400">{formatBytes(f.size)}</p>
                      </div>
                      <a
                        href={f.url}
                        download={f.name}
                        className="rounded-lg bg-violet-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-violet-500"
                      >
                        Download
                      </a>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={sendChat} className="flex gap-2">
                <input
                  value={msgInput}
                  onChange={(e) => setMsgInput(e.target.value)}
                  placeholder="Send a quick P2P message…"
                  className="h-10 flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 text-[13px] text-zinc-900 outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  className="h-10 rounded-xl bg-zinc-900 px-4 text-[13px] font-medium text-white dark:bg-white dark:text-zinc-900"
                >
                  Send
                </button>
              </form>

              {messages.length > 0 && (
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl bg-zinc-50 p-3 text-[13px] dark:bg-zinc-950">
                  {messages.map((m, i) => (
                    <div key={i} className={m.from === 'me' ? 'text-right text-violet-600 dark:text-violet-400' : 'text-zinc-800 dark:text-zinc-200'}>
                      <span className="text-[11px] opacity-60">{m.from === 'me' ? 'You: ' : 'Peer: '}</span>
                      {m.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
