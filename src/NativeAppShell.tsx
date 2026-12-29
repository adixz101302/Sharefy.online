import {
  Component,
  Dispatch,
  FormEvent,
  ReactNode,
  SetStateAction,
  useState,
} from 'react'
import RoomWorkspace, { type PendingRoomAction } from './RoomWorkspace'
import LocalDrop from './LocalDrop'
import Feedback from './Feedback'
import PrivacyPage from './PrivacyPage'

type AppTab = 'clipboard' | 'localdrop' | 'more'

class AppErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-md px-4 py-12 text-center">
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5">
            <p className="text-[14px] font-semibold text-red-600 dark:text-red-400">
              Something went wrong
            </p>
            <p className="mt-1 text-[12px] text-zinc-600 dark:text-zinc-400">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null })
                this.props.onReset()
              }}
              className="mt-4 h-9 rounded-xl bg-zinc-900 px-4 text-[13px] font-medium text-white dark:bg-white dark:text-zinc-900"
            >
              Reload view
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export default function NativeAppShell({
  dark,
  setDark,
  enabled,
  roomActive,
  pendingAction,
  clearPendingAction,
  onRoomCodeChange,
  onCreateRoom,
  onJoinRoom,
  onExitRoom,
  showToast,
}: {
  dark: boolean
  setDark: Dispatch<SetStateAction<boolean>>
  enabled: boolean
  roomActive: boolean
  pendingAction: PendingRoomAction
  clearPendingAction: () => void
  onRoomCodeChange: (code: string | null) => void
  onCreateRoom: () => void
  onJoinRoom: (code: string) => void
  onExitRoom: () => void
  showToast: (msg: string) => void
}) {
  const [tab, setTab] = useState<AppTab>('clipboard')
  const [moreView, setMoreView] = useState<'menu' | 'feedback' | 'privacy'>('menu')
  const [mode, setMode] = useState<'create' | 'join'>('create')
  const [joinCode, setJoinCode] = useState('')

  const onSubmitJoin = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (joinCode.length !== 6) return
    onJoinRoom(joinCode)
    setJoinCode('')
  }

  const showMoreBack = tab === 'more' && moreView !== 'menu'
  const headerTitle =
    tab === 'localdrop'
      ? 'Local Drop'
      : tab === 'more'
        ? moreView === 'feedback'
          ? 'Feedback'
          : moreView === 'privacy'
            ? 'Privacy Policy'
            : 'More'
        : null

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-100 dark:bg-zinc-950 transition-colors">
      {/* Native-style Top App Bar */}
      <header
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        className="sticky top-0 z-40 select-none border-b border-zinc-200/80 bg-white/90 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            {showMoreBack ? (
              <button
                type="button"
                onClick={() => setMoreView('menu')}
                className="flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-[14px] font-medium text-zinc-700 active:bg-zinc-100 dark:text-zinc-200 dark:active:bg-zinc-800"
              >
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>{headerTitle}</span>
              </button>
            ) : headerTitle ? (
              <span className="text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {headerTitle}
              </span>
            ) : (
              <span className="sharefy-word text-[22px] leading-none font-bold text-violet-600 dark:text-violet-400">
                Sharefy
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle theme"
            className="size-9 grid place-items-center rounded-xl text-zinc-600 active:scale-95 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 transition"
          >
            {dark ? (
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4-1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4 1.4" />
              </svg>
            ) : (
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Main Scroll Area */}
      <main className="flex-1 overflow-y-auto pb-24">
        <AppErrorBoundary
          onReset={() => {
            setTab('clipboard')
            setMoreView('menu')
          }}
        >
          {tab === 'localdrop' ? (
            <LocalDrop
              embedded
              dark={dark}
              setDark={setDark}
              onBack={() => setTab('clipboard')}
            />
          ) : tab === 'more' ? (
            moreView === 'feedback' ? (
              <Feedback
                embedded
                dark={dark}
                setDark={setDark}
                onBack={() => setMoreView('menu')}
              />
            ) : moreView === 'privacy' ? (
              <PrivacyPage
                embedded
                dark={dark}
                setDark={setDark}
                onBack={() => setMoreView('menu')}
                onOpenFeedback={() => setMoreView('feedback')}
              />
            ) : (
              <div className="mx-auto max-w-md space-y-3 px-4 py-5">
                <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <p className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-50">
                    Sharefy for Android
                  </p>
                  <p className="mt-1 text-[12px] leading-5 text-zinc-500 dark:text-zinc-400">
                    Live 6-character clipboard sync, 250 MB temporary cloud rooms, and unlimited peer-to-peer Local Drop.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setMoreView('feedback')}
                  className="flex w-full items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-[14px] font-medium text-zinc-900 active:scale-[0.99] transition dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <span>Feedback &amp; Queries</span>
                  <span className="text-zinc-400">→</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMoreView('privacy')}
                  className="flex w-full items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-[14px] font-medium text-zinc-900 active:scale-[0.99] transition dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <span>Privacy Policy</span>
                  <span className="text-zinc-400">→</span>
                </button>

                <a
                  href="https://buymeacoffee.com/sharefy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3.5 text-[14px] font-medium text-amber-700 active:scale-[0.99] transition dark:text-amber-300"
                >
                  <span>☕ Buy Me a Coffee</span>
                  <span>↗</span>
                </a>

                <p className="pt-2 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                  sharefy.online · support.sharefy@gmail.com
                </p>
              </div>
            )
          ) : roomActive ? (
            <RoomWorkspace
              embedded
              dark={dark}
              setDark={setDark}
              openFeedback={() => {
                setTab('more')
                setMoreView('feedback')
              }}
              showToast={showToast}
              pendingAction={pendingAction}
              clearPendingAction={clearPendingAction}
              onRoomCodeChange={onRoomCodeChange}
              onExit={onExitRoom}
            />
          ) : (
            <div className="mx-auto flex max-w-md flex-col px-4 py-6">
              <div className="mb-5">
                <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  Your clipboard, everywhere.
                </h1>
                <p className="mt-1 text-[13px] text-zinc-500 dark:text-zinc-400">
                  Sync text, code, or files up to 250 MB across devices.
                </p>
              </div>

              <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-950/70">
                  <button
                    type="button"
                    onClick={() => setMode('create')}
                    className={`h-10 rounded-lg text-[13px] font-medium transition ${
                      mode === 'create'
                        ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Start a Share
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('join')}
                    className={`h-10 rounded-lg text-[13px] font-medium transition ${
                      mode === 'join'
                        ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Join with Code
                  </button>
                </div>

                {mode === 'create' ? (
                  <div className="mt-5 text-center">
                    <p className="text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                      Instant 6-character live room
                    </p>
                    <p className="mt-1 text-[12px] text-zinc-500 dark:text-zinc-400">
                      Auto-expires in 12 hours (6h for cloud files).
                    </p>
                    <button
                      onClick={onCreateRoom}
                      disabled={!enabled}
                      className="mt-5 h-12 w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[14px] font-semibold shadow-[0_8px_24px_-8px_rgb(124_58_237_/_0.6)] active:scale-[0.99] disabled:opacity-40 transition"
                    >
                      Create Live Clipboard →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={onSubmitJoin} className="mt-5">
                    <label className="block text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                      Enter 6-character room code
                    </label>
                    <input
                      value={joinCode}
                      onChange={(e) =>
                        setJoinCode(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-HJ-NP-Z2-9]/g, '')
                            .slice(0, 6),
                        )
                      }
                      placeholder="ABC123"
                      inputMode="text"
                      autoComplete="off"
                      aria-label="Room code"
                      className="mt-2 h-12 w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 text-center font-mono text-[18px] font-semibold tracking-[0.25em] uppercase text-zinc-900 outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 select-text"
                    />
                    <button
                      type="submit"
                      disabled={!enabled || joinCode.length !== 6}
                      className="mt-3 h-12 w-full rounded-xl bg-zinc-900 text-white text-[14px] font-semibold active:scale-[0.99] disabled:opacity-40 dark:bg-white dark:text-zinc-900 transition"
                    >
                      Join Room →
                    </button>
                  </form>
                )}
              </div>

              <button
                type="button"
                onClick={() => setTab('localdrop')}
                className="mt-4 flex items-center justify-between rounded-2xl border border-violet-500/30 bg-violet-500/10 px-4 py-3.5 text-left transition active:scale-[0.99]"
              >
                <div>
                  <p className="text-[13px] font-semibold text-violet-700 dark:text-violet-300">
                    Local Drop (Unlimited P2P)
                  </p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                    Beam files of any size directly between devices
                  </p>
                </div>
                <span className="text-violet-600 dark:text-violet-300">→</span>
              </button>
            </div>
          )}
        </AppErrorBoundary>
      </main>

      {/* Native-style Bottom Navigation Bar */}
      <nav
        aria-label="App navigation"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-3 select-none border-t border-zinc-200/80 bg-white/95 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/95"
      >
        <button
          type="button"
          onClick={() => setTab('clipboard')}
          className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium active:scale-95 transition ${
            tab === 'clipboard'
              ? 'text-violet-600 dark:text-violet-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          <span className="mt-1">Clipboard</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('localdrop')}
          className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium active:scale-95 transition ${
            tab === 'localdrop'
              ? 'text-violet-600 dark:text-violet-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
          <span className="mt-1">Local Drop</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('more')
            setMoreView('menu')
          }}
          className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium active:scale-95 transition ${
            tab === 'more'
              ? 'text-violet-600 dark:text-violet-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="1" />
            <circle cx="19" cy="12" r="1" />
            <circle cx="5" cy="12" r="1" />
          </svg>
          <span className="mt-1">More</span>
        </button>
      </nav>
    </div>
  )
}
