import {
  ChangeEvent,
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useRoom, type ShareFile, ROOM_TTL_HOURS } from './useRoom'
import { decryptBuffer } from './crypto'

const NOTE_KEY = 'mininic:note'

const TTL_LABEL =
  ROOM_TTL_HOURS % 24 === 0
    ? `${ROOM_TTL_HOURS / 24} day${ROOM_TTL_HOURS === 24 ? '' : 's'}`
    : `${ROOM_TTL_HOURS} hour${ROOM_TTL_HOURS === 1 ? '' : 's'}`

export type PendingRoomAction =
  | { type: 'create' }
  | { type: 'join'; code: string }
  | null

export default function RoomWorkspace({
  dark,
  setDark,
  openFeedback,
  showToast,
  pendingAction,
  clearPendingAction,
  onRoomCodeChange,
  onExit,
  embedded = false,
}: {
  dark: boolean
  setDark: Dispatch<SetStateAction<boolean>>
  openFeedback: () => void
  showToast: (msg: string) => void
  pendingAction: PendingRoomAction
  clearPendingAction: () => void
  onRoomCodeChange: (code: string | null) => void
  onExit: () => void
  embedded?: boolean
}) {
  const [text, setText] = useState(() => localStorage.getItem(NOTE_KEY) ?? '')
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const userEditedRef = useRef(false)

  const applySnapshot = useCallback((incoming: string) => {
    userEditedRef.current = false
    setText(incoming)
  }, [])

  const room = useRoom(applySnapshot)
  const { code, ready, publish } = room
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [filePassword, setFilePassword] = useState('')

  useEffect(() => {
    onRoomCodeChange(code)
  }, [code, onRoomCodeChange])

  useEffect(() => {
    if (!pendingAction) return
    const action = pendingAction
    clearPendingAction()
    if (action.type === 'create') {
      void room.create()
    } else if (action.type === 'join') {
      void room.join(action.code).then((ok) => {
        if (!ok) {
          showToast('Room not found or expired')
        }
      })
    }
  }, [pendingAction, clearPendingAction, room, showToast])

  useEffect(() => {
    const id = setTimeout(() => localStorage.setItem(NOTE_KEY, text), 400)
    return () => clearTimeout(id)
  }, [text])

  useEffect(() => {
    userEditedRef.current = false
  }, [code])

  useEffect(() => {
    if (!code || !ready || !userEditedRef.current) return
    const id = setTimeout(() => publish(text), 300)
    return () => clearTimeout(id)
  }, [text, code, ready, publish])

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    userEditedRef.current = true
    room.markTyping()
    setText(e.target.value)
  }

  const copy = async () => {
    if (!text) return showToast('Nothing to copy')
    try {
      await navigator.clipboard.writeText(text)
      showToast('Copied')
    } catch {
      taRef.current?.select()
      document.execCommand('copy')
      showToast('Copied')
    }
  }

  const download = () => {
    if (!text) return showToast('Nothing to download')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'note.txt'
    a.click()
    URL.revokeObjectURL(a.href)
    showToast('Saved note.txt')
  }

  const clear = () => {
    setText('')
    room.publish('')
    taRef.current?.focus()
    showToast('Cleared')
  }

  const shareOrigin =
    typeof window !== 'undefined' &&
    (location.protocol === 'capacitor:' || (location.hostname === 'localhost' && !import.meta.env.DEV))
      ? 'https://sharefy.online'
      : location.origin

  const copyRoomLink = async () => {
    const url = `${shareOrigin}/?room=${room.code}`
    if (embedded && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Sharefy Room ${room.code}`, url })
        return
      } catch {
        // user cancelled share sheet or unsupported — fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      showToast('Link copied — open it on any device')
    } catch {
      window.prompt('Copy this link:', url)
    }
  }

  const attachFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return
    if (!room.code) {
      showToast('Start a share to attach files')
      return
    }
    setUploading(true)
    let inlined = false
    let note = text
    for (const file of Array.from(list)) {
      const isTexty =
        file.type.startsWith('text/') ||
        /\.(txt|md|json|js|ts|tsx|jsx|py|c|cpp|h|java|rs|go|rb|sh|yml|yaml|css|html|csv|log|xml)$/i.test(
          file.name,
        )
      if (isTexty) {
        try {
          const content = await file.text()
          note = note
            ? `${note}\n\n--- ${file.name} ---\n${content}`
            : `--- ${file.name} ---\n${content}`
          inlined = true
        } catch {
          /* fall through — still attach it as a file */
        }
      }
      await room.addFile(file, filePassword)
    }
    if (inlined) {
      userEditedRef.current = true
      room.markTyping()
      setText(note)
    }
    setUploading(false)
    showToast(inlined ? 'Attached & pasted into the note' : 'Attached')
  }

  const downloadSharedFile = async (f: ShareFile) => {
    try {
      let bytes: Uint8Array | ArrayBuffer
      if (f.r2Key) {
        const res = await fetch(`${shareOrigin === location.origin ? '' : shareOrigin}/api/file/${encodeURIComponent(f.r2Key)}`)
        if (!res.ok) {
          showToast(res.status === 410 ? 'File expired' : 'Download failed')
          return
        }
        bytes = await res.arrayBuffer()
      } else if (f.data) {
        const bin = atob(f.data)
        const arr = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
        bytes = arr
      } else {
        showToast('File unavailable')
        return
      }

      if (f.encrypted) {
        const pass = window.prompt(`Enter password to decrypt "${f.name}":`)
        if (!pass) return
        try {
          bytes = await decryptBuffer(
            bytes instanceof Uint8Array ? (bytes.buffer as ArrayBuffer) : bytes,
            pass,
          )
        } catch {
          showToast('Incorrect password')
          return
        }
      }

      const blob = new Blob([bytes as BlobPart], { type: f.mime || 'application/octet-stream' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = f.name || 'file'
      a.click()
      URL.revokeObjectURL(a.href)
    } catch {
      showToast('Download failed')
    }
  }

  const words = text.trim() ? text.trim().split(/\s+/).length : 0

  const ghost =
    'h-8 px-2.5 rounded-lg text-[13px] text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 ' +
    'dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition'

  if (!room.code) {
    return (
      <div className={embedded ? 'grid min-h-[55vh] place-items-center px-4 text-center' : 'min-h-dvh grid place-items-center px-4 text-center'}>
        <div className="space-y-3">
          <p className="text-[14px] text-zinc-600 dark:text-zinc-300">
            {room.error || 'Connecting to room…'}
          </p>
          {room.error && (
            <button
              onClick={onExit}
              className="h-9 rounded-lg bg-zinc-900 px-4 text-[13px] font-medium text-white dark:bg-white dark:text-zinc-900"
            >
              Back to home
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={embedded ? 'px-3 py-4' : 'flex min-h-dvh flex-col items-center justify-center px-4 py-10'}>
      <div className="mx-auto w-full max-w-2xl">
        <div
          className="relative rounded-2xl border border-zinc-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.12)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-[0_1px_2px_rgba(0,0,0,0.4),0_16px_40px_-16px_rgba(0,0,0,0.7)]"
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(e) => {
            const rel = e.relatedTarget
            if (rel instanceof Node && e.currentTarget.contains(rel)) return
            setDragging(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            void attachFiles(e.dataTransfer.files)
          }}
        >
          {dragging && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-violet-500/60 bg-violet-500/10 text-[14px] font-medium text-violet-600 dark:text-violet-300">
              Drop to attach
            </div>
          )}
          <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-3">
              <button
                onClick={copyRoomLink}
                title="Copy share link"
                className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                <span className="font-mono text-[15px] font-semibold tracking-[0.18em] text-zinc-900 dark:text-zinc-50">
                  {room.code}
                </span>
                <svg
                  className="size-3.5 text-zinc-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="9" y="9" width="11" height="11" rx="2" />
                  <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                </svg>
              </button>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-[12px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                <span
                  className={`size-1.5 rounded-full ${
                    !room.connected
                      ? 'bg-red-500'
                      : room.ready
                        ? 'bg-emerald-500'
                        : 'bg-amber-400 animate-pulse'
                  }`}
                />
                {!room.connected ? 'Offline' : room.ready ? 'Live' : 'Connecting…'}
                {room.ready &&
                  room.peers > 0 &&
                  ` · ${room.peers} other${room.peers > 1 ? 's' : ''}`}
              </span>
              {!embedded && (
                <button
                  onClick={() => setDark((d) => !d)}
                  aria-label="Toggle theme"
                  className="size-8 grid place-items-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition"
                >
                  {dark ? '☀' : '☾'}
                </button>
              )}
            </div>
          </header>

          <textarea
            ref={taRef}
            autoFocus
            spellCheck={false}
            value={text}
            onChange={onChange}
            placeholder="Type or paste here — links, code, notes, anything. It appears on every other device in this share."
            className="block w-full h-[45vh] min-h-[220px] px-5 py-4 bg-transparent text-[15px] leading-7 text-zinc-900 placeholder:text-zinc-300 dark:text-zinc-100 dark:placeholder:text-zinc-600 outline-none resize-none"
          />

          {Object.values(room.files).length > 0 && (
            <ul className="divide-y divide-zinc-100 border-t border-zinc-200 dark:divide-zinc-800/70 dark:border-zinc-800">
              {Object.values(room.files)
                .sort((a, b) => b.addedAt - a.addedAt)
                .map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-5 py-2.5">
                    <FileIcon mime={f.mime} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                        {f.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatBytes(f.size)} · {f.encrypted ? '🔒 Encrypted · ' : ''}shared by anyone who has this link
                      </p>
                    </div>
                    <button onClick={() => downloadSharedFile(f)} className={ghost}>
                      Download
                    </button>
                    <button
                      onClick={() => room.removeFile(f.id)}
                      title="Remove this file"
                      className={`${ghost} px-2`}
                    >
                      <svg
                        className="size-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </li>
                ))}
            </ul>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-t border-zinc-200 dark:border-zinc-800">
            <p className="text-[12px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {words.toLocaleString()} words · {text.length.toLocaleString()} chars
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  void attachFiles(e.target.files)
                  e.target.value = ''
                }}
              />
              <input
                type="password"
                autoComplete="new-password"
                value={filePassword}
                onChange={(e) => setFilePassword(e.target.value)}
                placeholder="File password (opt)"
                title="Optional: type a password before attaching to encrypt files in your browser (max 50 MB)"
                aria-label="Optional file encryption password"
                className="h-8 w-36 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-[12px] text-zinc-800 placeholder:text-zinc-400 outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className={`${ghost} disabled:opacity-50`}
              >
                {uploading ? 'Attaching…' : 'Attach'}
              </button>
              <button onClick={copy} className={ghost}>
                Copy
              </button>
              <button onClick={download} className={ghost}>
                Save
              </button>
              <button
                onClick={clear}
                className={`${ghost} text-red-500/80 hover:text-red-600 dark:text-red-400/80 dark:hover:text-red-400`}
              >
                Clear
              </button>
              <button
                onClick={() => {
                  room.leave()
                  onExit()
                }}
                className={ghost}
              >
                Leave
              </button>
              {!embedded && (
                <button
                  onClick={openFeedback}
                  className={`${ghost} text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300`}
                >
                  Feedback
                </button>
              )}
            </div>
          </footer>
          {filePassword.trim() && (
            <div className="border-t border-violet-500/20 bg-violet-500/5 px-4 py-2 text-[11px] text-violet-700 dark:text-violet-300">
              🔒 Attached files will be encrypted in your browser before upload (max 50 MB). Recipients will need this password to download.
            </div>
          )}
        </div>

        {room.error && (
          <p className="mt-4 text-center text-[13px] text-red-500 dark:text-red-400">
            {room.error}
          </p>
        )}
        <p className="mt-5 text-center text-[12px] text-zinc-500 dark:text-zinc-400">
          {room.enabled
            ? `Shares sync live · links expire after ${TTL_LABEL} · enter a file password before attaching to encrypt (max 50 MB)`
            : 'Firebase not configured — running offline'}
        </p>
      </div>
    </div>
  )
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function FileIcon({ mime }: { mime: string }) {
  const color = mime.startsWith('image/')
    ? 'text-sky-500'
    : /pdf/.test(mime)
      ? 'text-red-500'
      : mime.startsWith('text/')
        ? 'text-zinc-500'
        : 'text-violet-500'
  return (
    <svg
      className={`size-4 shrink-0 ${color}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  )
}
