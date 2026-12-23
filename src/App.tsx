import {
  ChangeEvent,
  Dispatch,
  FormEvent,
  Suspense,
  SetStateAction,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useRoom, type Room, type ShareFile, ROOM_TTL_HOURS } from './useRoom'
import { decryptBuffer } from './crypto'

const Feedback = lazy(() => import('./Feedback'))
const Admin = lazy(() => import('./Admin'))
const LocalDrop = lazy(() => import('./LocalDrop'))
const ExtensionPage = lazy(() => import('./ExtensionPage'))

const NOTE_KEY = 'mininic:note'
const THEME_KEY = 'mininic:theme'

// human-readable TTL that tracks whatever VITE_SHARE_TTL_HOURS is set to
const TTL_LABEL =
  ROOM_TTL_HOURS % 24 === 0 ? `${ROOM_TTL_HOURS / 24} day${ROOM_TTL_HOURS === 24 ? '' : 's'}` : `${ROOM_TTL_HOURS} hour${ROOM_TTL_HOURS === 1 ? '' : 's'}`

export default function App() {
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) !== 'light')
  useEffect(() => {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light')
  }, [dark])

  const [text, setText] = useState(() => localStorage.getItem(NOTE_KEY) ?? '')
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  // set on user keystrokes, cleared by remote snapshots and room changes — so
  // the stale local note in localStorage can't be republished into a room
  const userEditedRef = useRef(false)

  // remote snapshots replace the editor contents wholesale
  const applySnapshot = useCallback((incoming: string) => {
    userEditedRef.current = false
    setText(incoming)
  }, [])
  const room = useRoom(applySnapshot)
  const { code, ready, publish } = room
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [filePassword, setFilePassword] = useState('')
  // feedback is a public page — ?page=feedback deep-links it, like ?room= does.
  // the admin panel is intentionally NOT linked anywhere; you reach it only by
  // opening the secret URL (?admin=<token>). The token is baked into the bundle,
  // so it is "hard to find," not cryptographically unbreakable — the truly
  // locked version is Firebase/Google sign-in, which isn't wired up yet.
  const resolvePage = () => {
    const path = location.pathname.replace(/\/+$/, '') || '/'
    const pageParam = new URLSearchParams(location.search).get('page')
    if (path === '/feedback' || pageParam === 'feedback') return 'feedback' as const
    if (path === '/localdrop' || pageParam === 'localdrop') return 'localdrop' as const
    if (path === '/extension' || pageParam === 'extension') return 'extension' as const
    return null
  }
  const initialPage = resolvePage()
  const adminParam = new URLSearchParams(location.search).get('admin')
  const ADMIN_TOKEN = import.meta.env.VITE_ADMIN_TOKEN
  const [feedback, setFeedback] = useState(() => initialPage === 'feedback')
  const [localDrop, setLocalDrop] = useState(() => initialPage === 'localdrop')
  const [extensionPage, setExtensionPage] = useState(() => initialPage === 'extension')
  const [admin, setAdmin] = useState(
    () => !!ADMIN_TOKEN && !!adminParam && adminParam === ADMIN_TOKEN,
  )

  const setPage = (next: 'feedback' | 'localdrop' | 'extension' | null) => {
    setFeedback(next === 'feedback')
    setLocalDrop(next === 'localdrop')
    setExtensionPage(next === 'extension')
    setAdmin(false)
    const url = new URL(location.href)
    url.searchParams.delete('admin')
    url.searchParams.delete('page')
    url.pathname = next ? `/${next}` : '/'
    history.pushState(null, '', url)
  }

  useEffect(() => {
    const onPopState = () => {
      const next = resolvePage()
      setFeedback(next === 'feedback')
      setLocalDrop(next === 'localdrop')
      setExtensionPage(next === 'extension')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  const openFeedback = () => setPage('feedback')
  const openLocalDrop = () => setPage('localdrop')
  const openExtension = () => setPage('extension')
  const closePage = () => setPage(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2400)
  }, [])

  // local persistence — also the fallback when no room is open
  useEffect(() => {
    const id = setTimeout(() => localStorage.setItem(NOTE_KEY, text), 400)
    return () => clearTimeout(id)
  }, [text])

  // push to the room, debounced so we don't write on every keystroke.
  // Only publishes text the user actually typed in this room — otherwise a
  // reload would republish the stale localStorage note over the real room.
  useEffect(() => {
    userEditedRef.current = false
  }, [room.code])
  useEffect(() => {
    if (!code || !ready || !userEditedRef.current) return
    const id = setTimeout(() => publish(text), 300)
    return () => clearTimeout(id)
  }, [text, code, ready, publish])

  useEffect(() => {
    const setMeta = (name: string, content: string) => {
      let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
      if (!el) {
        el = document.createElement('meta')
        el.name = name
        document.head.appendChild(el)
      }
      el.content = content
    }
    const setCanonical = (href: string) => {
      let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
      if (!el) {
        el = document.createElement('link')
        el.rel = 'canonical'
        document.head.appendChild(el)
      }
      el.href = href
    }

    if (room.code) {
      document.title = `${room.code} — Sharefy`
      setMeta('robots', 'noindex, nofollow')
      setCanonical('https://sharefy.online/')
    } else if (localDrop) {
      document.title = 'Local Drop — Unlimited P2P File Transfer | Sharefy'
      setMeta(
        'description',
        'Send files of any size directly between phone and PC over WebRTC peer-to-peer with no upload limits and no account.',
      )
      setMeta('robots', 'index, follow')
      setCanonical('https://sharefy.online/localdrop')
    } else if (extensionPage) {
      document.title = 'Browser Extension — Instant Clipboard & Tab Sync | Sharefy'
      setMeta(
        'description',
        'Install the Sharefy browser extension for Chrome, Edge, Brave, and Firefox to send links, text, and files up to 250 MB between desktop and mobile.',
      )
      setMeta('robots', 'index, follow')
      setCanonical('https://sharefy.online/extension')
    } else if (feedback) {
      document.title = 'Feedback & Queries — Sharefy'
      setMeta('robots', 'index, follow')
      setCanonical('https://sharefy.online/feedback')
    } else {
      document.title = 'Sharefy — Free Online Clipboard & Cross-Device File Share'
      setMeta(
        'description',
        'Free online clipboard and file sharing between phone and PC. Copy text, code, links, or files up to 250 MB (or unlimited P2P via Local Drop) with a 6-character link. No sign-up required.',
      )
      setMeta('robots', 'index, follow')
      setCanonical('https://sharefy.online/')
    }
  }, [room.code, localDrop, extensionPage, feedback])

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

  const copyRoomLink = async () => {
    const url = `${location.origin}${location.pathname}?room=${room.code}`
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
      // text-y files get pasted straight into the note too, so they can be
      // copy-pasted across devices like any other text
      const isTexty =
        file.type.startsWith('text/') || /\.(txt|md|json|js|ts|tsx|jsx|py|c|cpp|h|java|rs|go|rb|sh|yml|yaml|css|html|csv|log|xml)$/i.test(file.name)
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
        const res = await fetch(`/api/file/${encodeURIComponent(f.r2Key)}`)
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
          bytes = await decryptBuffer(bytes instanceof Uint8Array ? (bytes.buffer as ArrayBuffer) : bytes, pass)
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

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-dvh bg-zinc-100 dark:bg-zinc-950 transition-colors">
        <Suspense fallback={<div className="min-h-dvh grid place-items-center text-[13px] text-zinc-500">Loading…</div>}>
          {admin ? (
            <Admin dark={dark} setDark={setDark} onBack={closePage} />
          ) : extensionPage ? (
            <ExtensionPage dark={dark} setDark={setDark} onBack={closePage} onOpenLocalDrop={openLocalDrop} />
          ) : localDrop ? (
            <LocalDrop dark={dark} setDark={setDark} onBack={closePage} />
          ) : feedback ? (
            <Feedback dark={dark} setDark={setDark} onBack={closePage} />
          ) : !room.code ? (
            <Landing room={room} dark={dark} setDark={setDark} openFeedback={openFeedback} openLocalDrop={openLocalDrop} openExtension={openExtension} />
          ) : (
            <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
            <div className="w-full max-w-2xl">
            <div
              className="relative rounded-2xl border border-zinc-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.12)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-[0_1px_2px_rgba(0,0,0,0.4),0_16px_40px_-16px_rgba(0,0,0,0.7)]"
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={(e) => {
                // relatedTarget is null when the pointer leaves the window —
                // only clear the overlay when actually leaving the card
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
                    <span className="flex items-center gap-1.5 text-[12px] text-zinc-400 dark:text-zinc-500 tabular-nums">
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
                    <button
                      onClick={() => setDark((d) => !d)}
                      aria-label="Toggle theme"
                      className="size-8 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      <ThemeIcon dark={dark} />
                    </button>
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
                            <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                              {formatBytes(f.size)} · shared by anyone who has this link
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

                <footer className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-zinc-200 dark:border-zinc-800">
                  <p className="text-[12px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {words.toLocaleString()} words · {text.length.toLocaleString()} characters
                  </p>
                  <div className="flex items-center gap-1">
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
                      value={filePassword}
                      onChange={(e) => setFilePassword(e.target.value)}
                      placeholder="Lock password (opt)"
                      aria-label="Optional file password"
                      className="h-8 w-36 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-[12px] text-zinc-800 placeholder:text-zinc-400 outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className={`${ghost} disabled:opacity-50`}
                    >
                      {uploading ? 'Attaching…' : 'Attach file'}
                    </button>
                    <button onClick={copy} className={ghost}>
                      Copy
                    </button>
                    <button onClick={download} className={ghost}>
                      Download
                    </button>
                    <button
                      onClick={clear}
                      className={`${ghost} text-red-500/80 hover:text-red-600 dark:text-red-400/80 dark:hover:text-red-400`}
                    >
                      Clear
                    </button>
                    <button onClick={room.leave} className={ghost}>
                      Leave
                    </button>
                    <button
                      onClick={openFeedback}
                      className={`${ghost} text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300`}
                    >
                      Feedback
                    </button>
                  </div>
                </footer>
              </div>

              {room.error && (
                <p className="mt-4 text-center text-[13px] text-red-500 dark:text-red-400">
                  {room.error}
                </p>
              )}
              <p className="mt-5 text-center text-[12px] text-zinc-400 dark:text-zinc-600">
                {room.enabled
                  ? `Shares sync live · links expire after ${TTL_LABEL}`
                  : 'Firebase not configured — running offline'}
              </p>
            </div>
          </div>
        )}
        </Suspense>
      </div>

      <div
        aria-live="polite"
        className={`pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-zinc-900 text-white text-[13px] shadow-lg dark:bg-white dark:text-zinc-900 transition-all duration-300 ${
          toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
        }`}
      >
        {toast}
      </div>
    </div>
  )
}

function Landing({
  room,
  dark,
  setDark,
  openFeedback,
  openLocalDrop,
  openExtension,
}: {
  room: Room
  dark: boolean
  setDark: Dispatch<SetStateAction<boolean>>
  openFeedback: () => void
  openLocalDrop: () => void
  openExtension: () => void
}) {
  const [joinCode, setJoinCode] = useState('')
  const [heroTab, setHeroTab] = useState<'create' | 'join'>('create')
  const [openFaq, setOpenFaq] = useState(0)

  const onSubmitJoin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (await room.join(joinCode)) setJoinCode('')
  }

  return (
    <div>
      {/* --- nav ---------------------------------------------------------------- */}
      <nav className="sticky top-0 z-40 border-b border-zinc-200/70 bg-zinc-100/80 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/80">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <a
            href="#top"
            className="sharefy-word text-[22px] leading-none font-bold text-violet-600 dark:text-violet-400"
            onClick={(e) => {
              e.preventDefault()
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          >
            Sharefy
          </a>
          <div className="hidden items-center gap-6 text-[13px] text-zinc-500 dark:text-zinc-400 sm:flex">
            <a href="#how" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition">
              How it works
            </a>
            <a href="#features" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition">
              Features
            </a>
            <a href="#faq" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition">
              FAQ
            </a>
            <a
              href="/localdrop"
              onClick={(e) => {
                e.preventDefault()
                openLocalDrop()
              }}
              className="text-[13px] font-medium text-violet-600 hover:text-violet-500 transition dark:text-violet-400 dark:hover:text-violet-300"
            >
              Local Drop
            </a>
            <a
              href="/extension"
              onClick={(e) => {
                e.preventDefault()
                openExtension()
              }}
              className="text-[13px] text-zinc-500 hover:text-zinc-900 transition dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Extension
            </a>
            <a
              href="/feedback"
              onClick={(e) => {
                e.preventDefault()
                openFeedback()
              }}
              className="text-[13px] text-zinc-500 hover:text-zinc-900 transition dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Feedback
            </a>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="size-8 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/60 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <ThemeIcon dark={dark} />
            </button>
            <button
              onClick={() => void room.create()}
              disabled={!room.enabled}
              className="h-8 rounded-lg bg-zinc-900 text-white text-[13px] font-medium px-3.5 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 transition"
            >
              Start a share
            </button>
          </div>
        </div>
      </nav>

      {/* --- hero --------------------------------------------------------------- */}
      <main>
      <section id="start" className="relative overflow-hidden">
        {/* subtle ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[44rem] rounded-full bg-gradient-to-tr from-violet-500/20 via-indigo-500/15 to-fuchsia-500/15 blur-3xl dark:from-violet-600/20 dark:via-indigo-600/15 dark:to-fuchsia-600/10"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-14 pb-16 sm:pt-20 sm:pb-24 lg:grid-cols-12 lg:gap-10">
          {/* Left: Brand & Value Prop */}
          <div className="lg:col-span-7 text-center lg:text-left">
            <span className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/80 px-3 py-1 text-[12px] font-medium text-zinc-600 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live cross-device sync · No sign-up
            </span>

            <h1 className="mt-6 text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-6xl leading-[1.08]">
              Your clipboard,{' '}
              <span className="bg-gradient-to-r from-violet-600 via-indigo-500 to-fuchsia-500 bg-clip-text text-transparent dark:from-violet-400 dark:via-indigo-400 dark:to-fuchsia-400">
                everywhere.
              </span>
            </h1>

            <p className="mt-5 max-w-xl mx-auto lg:mx-0 text-[16px] leading-7 text-zinc-600 dark:text-zinc-400">
              Copy text, code, links, or files on one device and paste on another in real time. No
              accounts, no apps to install — just a 6-character link that stays live as it changes.
            </p>

            {/* Feature pills */}
            <div className="mt-7 flex flex-wrap items-center justify-center lg:justify-start gap-2.5 text-[12px] font-medium text-zinc-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white/70 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                <span className="size-1.5 rounded-full bg-violet-500" />
                Real-time Sync
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white/70 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                <span className="size-1.5 rounded-full bg-indigo-500" />
                250 MB File Drop
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white/70 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Auto-expires in {TTL_LABEL}
              </span>
            </div>
          </div>

          {/* Right: Interactive Quick-Launch Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-zinc-200/90 bg-white/90 p-5 shadow-[0_12px_40px_-15px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/90 dark:shadow-[0_20px_50px_-15px_rgba(0,0,0,0.7)]">
              {/* Card Tabs */}
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-950/70">
                <button
                  type="button"
                  onClick={() => setHeroTab('create')}
                  className={`h-9 rounded-lg text-[13px] font-medium transition ${
                    heroTab === 'create'
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  Start a Share
                </button>
                <button
                  type="button"
                  onClick={() => setHeroTab('join')}
                  className={`h-9 rounded-lg text-[13px] font-medium transition ${
                    heroTab === 'join'
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  Join with Code
                </button>
              </div>

              {heroTab === 'create' ? (
                <div className="mt-5">
                  <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/70 p-5 text-center dark:border-zinc-700 dark:bg-zinc-950/50">
                    <p className="text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                      Instant 6-character clipboard room
                    </p>
                    <p className="mt-1 text-[12px] text-zinc-500 dark:text-zinc-400">
                      Paste text, code, or drop files up to 250 MB (50 MB with password lock). Syncs live across all your devices.
                    </p>
                    <button
                      onClick={() => void room.create()}
                      disabled={!room.enabled}
                      className="mt-4 h-11 w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[14px] font-medium hover:from-violet-500 hover:to-indigo-500 shadow-[0_8px_24px_-8px_rgb(124_58_237_/_0.6)] disabled:opacity-40 disabled:cursor-not-allowed transition"
                    >
                      Create Live Clipboard →
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={onSubmitJoin} className="mt-5">
                  <label className="block text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                    Enter 6-character link code
                  </label>
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(cleanCodeInput(e.target.value))}
                    placeholder="ABC123"
                    inputMode="text"
                    autoComplete="off"
                    aria-label="Link code"
                    className="mt-2 h-12 w-full px-4 rounded-xl bg-zinc-50 border border-zinc-300 text-center text-[18px] font-mono font-semibold tracking-[0.25em] uppercase text-zinc-900 placeholder:text-zinc-400 outline-none focus:border-violet-500 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-violet-400 transition"
                  />
                  <button
                    type="submit"
                    disabled={!room.enabled || joinCode.length !== 6}
                    className="mt-3 h-11 w-full rounded-xl bg-zinc-900 text-white text-[14px] font-medium hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 transition"
                  >
                    Join Room →
                  </button>
                </form>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-zinc-200/80 pt-3 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <span>{room.enabled ? '● Ready · HTTPS encrypted' : 'Offline mode'}</span>
                <span>Expires in {TTL_LABEL}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --- how it works -------------------------------------------------------- */}
      <section id="how" className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            How it works
          </h2>
          <p className="mt-2 text-[14px] text-zinc-500 dark:text-zinc-400">
            Three steps, no account, no installs.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              {
                n: '1',
                t: 'Start a share',
                d: 'Click “Start a share” and get a 6-letter code — anything you type or paste is already saved and syncing.',
              },
              {
                n: '2',
                t: 'Open it anywhere',
                d: 'Send the link to your phone, tablet, or a friend’s browser — it opens in any device, no app download.',
              },
              {
                n: '3',
                t: 'Copy & paste across devices',
                d: 'Type on one screen, paste on another, both ways. Keep editing and watch it update live.',
              },
            ].map(({ n, t, d }) => (
              <div
                key={n}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-zinc-800 dark:bg-zinc-900"
              >
                <span className="grid size-7 place-items-center rounded-lg bg-zinc-900 text-[13px] font-bold text-white dark:bg-white dark:text-zinc-900">
                  {n}
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
                  {t}
                </h3>
                <p className="mt-1.5 text-[13px] leading-6 text-zinc-500 dark:text-zinc-400">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --- features ------------------------------------------------------------ */}
      <section
        id="features"
        className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/40"
      >
        <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Built to be out of the way
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              [
                'Phone ↔ PC, both ways',
                'Copy on one device, paste on the other — links, snippets, code, notes. No cable, no Bluetooth, no app.',
              ],
              ['Live, not just once', 'Keep typing on one device and watch it update everywhere, in real time.'],
              [
                'No account, no app',
                'Everything runs in the browser. Open the link on any phone, tablet, or PC and start pasting.',
              ],
              [
                `${TTL_LABEL} links`,
                `Shared content lives for ${TTL_LABEL}, then vanishes. No clutter, no cleanup.`,
              ],
              [
                'Copy, attach, or download',
                'Grab text to your clipboard, attach files up to 250 MB (50 MB with password lock), or use Local Drop for unlimited P2P transfers.',
              ],
              ['Plain text, no lock-in', 'Works with code, URLs, markdown, logs, or a full document — paste it anywhere, forever.'],
            ].map(([t, d]) => (
              <div
                key={t}
                className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-zinc-800 dark:bg-zinc-900"
              >
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">{t}</h3>
                <p className="mt-1.5 text-[13px] leading-6 text-zinc-500 dark:text-zinc-400">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --- faq ------------------------------------------------------------------ */}
      <section id="faq" className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Questions
          </h2>
          <div className="mt-8 space-y-3">
            {[
              [
                'What can I share?',
                'Text — links, code, snippets, markdown, logs, a full document — plus files up to 250 MB (50 MB with password lock): PDFs, images, videos, archives, and docs. For unlimited file sizes, use Local Drop (P2P).',
              ],
              ['Is it free?', 'Yes. No sign-up, no paywall, no ads. Open the link, type, done.'],
              [
                'Who can see my share?',
                'Anyone who has the 6-letter link code. Codes are random, and you can add an optional password lock for end-to-end encrypted rooms.',
              ],
              [
                'How long does a share last?',
                `${TTL_LABEL.charAt(0).toUpperCase() + TTL_LABEL.slice(1)} from the last activity, then it’s automatically deleted. Use Copy or Download to keep anything you need.`,
              ],
              [
                'Is there a size limit?',
                'Text: up to 200,000 characters per share. Cloud file uploads: up to 250 MB per file (50 MB with password lock). Local Drop P2P has no file size limit.',
              ],
              [
                'Does it work offline?',
                'Your last share stays on the device even without internet. Live sync between devices needs a connection.',
              ],
            ].map(([q, a], i) => (
              <div
                key={q}
                className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  aria-expanded={openFaq === i}
                  onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="text-[14px] font-medium text-zinc-900 dark:text-zinc-50">
                    {q}
                  </span>
                  <svg
                    className={`size-4 shrink-0 text-zinc-400 transition-transform ${
                      openFaq === i ? 'rotate-180' : ''
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <p
                  className={
                    openFaq === i
                      ? 'px-5 pb-4 text-[13px] leading-6 text-zinc-500 dark:text-zinc-400'
                      : 'hidden'
                  }
                >
                  {a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
      </main>

      {/* --- footer ---------------------------------------------------------------- */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 py-8 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="sharefy-word text-[16px] leading-none font-bold text-violet-600 dark:text-violet-400">
              Sharefy
            </span>
            <span className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
              — your clipboard, everywhere
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-zinc-500 dark:text-zinc-400">
            <a
              href="/localdrop"
              onClick={(e) => {
                e.preventDefault()
                openLocalDrop()
              }}
              className="text-[13px] font-medium text-violet-600 hover:text-violet-500 transition dark:text-violet-400 dark:hover:text-violet-300"
            >
              Local Drop
            </a>
            <a
              href="/extension"
              onClick={(e) => {
                e.preventDefault()
                openExtension()
              }}
              className="text-[13px] text-zinc-500 hover:text-zinc-900 transition dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Extension
            </a>
            <a
              href="/feedback"
              onClick={(e) => {
                e.preventDefault()
                openFeedback()
              }}
              className="transition hover:text-zinc-900 dark:hover:text-zinc-200"
            >
              Feedback &amp; queries
            </a>
            <span>React · Vite · Firebase · Built to be fast and quiet.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

// Accepts either a bare code or a pasted link — if it looks like a URL, pull the
// code out of ?room=; otherwise just keep the code letters/digits. The alphabet
// deliberately drops I O 0 1 (the same set the generator uses).
function cleanCodeInput(raw: string): string {
  const value = raw.trim()
  if (value.includes('://') || value.startsWith('/')) {
    const m = value.match(/[?&]room=([A-Za-z0-9]{6})/)
    if (m) return m[1].toUpperCase()
  }
  return value
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, '')
    .slice(0, 6)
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

function ThemeIcon({ dark }: { dark: boolean }) {
  return dark ? (
    <svg
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4-1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4 1.4" />
    </svg>
  ) : (
    <svg
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  )
}
