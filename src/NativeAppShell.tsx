import { Dispatch, FormEvent, SetStateAction, Suspense, lazy, useState } from 'react'
import type { PendingRoomAction } from './RoomWorkspace'

const RoomWorkspace = lazy(() => import('./RoomWorkspace'))
const LocalDrop = lazy(() => import('./LocalDrop'))
const Feedback = lazy(() => import('./Feedback'))
const PrivacyPage = lazy(() => import('./PrivacyPage'))

type AppTab = 'clipboard' | 'localdrop' | 'more'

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

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-100 dark:bg-zinc-950 transition-colors">
      {/* Native-style Top App Bar */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/90">
        <span className="sharefy-word text-[21px] leading-none font-bold text-violet-600 dark:text-violet-400">
          Sharefy
        </span>
        <button
          onClick={() => setDark((d) => !d)}
          aria-label="Toggle theme"
          className="size-9 grid place-items-center rounded-xl text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 transition"
        >
          {dark ? '☀' : '☾'}
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20">
        <Suspense
          fallback={
            <div className="grid min-h-[60vh] place-items-center text-[13px] text-zinc-500">
              Loading…
            </div>
          }
        >
          {tab === 'localdrop' ? (
            <LocalDrop
              dark={dark}
              setDark={setDark}
              onBack={() => setTab('clipboard')}
            />
          ) : tab === 'more' ? (
            moreView === 'feedback' ? (
              <Feedback
                dark={dark}
                setDark={setDark}
                onBack={() => setMoreView('menu')}
              />
            ) : moreView === 'privacy' ? (
              <PrivacyPage
                dark={dark}
                setDark={setDark}
                onBack={() => setMoreView('menu')}
                onOpenFeedback={() => setMoreView('feedback')}
              />
            ) : (
              <div className="mx-auto max-w-md space-y-3 px-4 py-6">
                <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  About &amp; Support
                </h1>
                <button
                  type="button"
                  onClick={() => setMoreView('feedback')}
                  className="flex w-full items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-4 text-left text-[14px] font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <span>Feedback &amp; Queries</span>
                  <span className="text-zinc-400">→</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMoreView('privacy')}
                  className="flex w-full items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-4 text-left text-[14px] font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <span>Privacy Policy</span>
                  <span className="text-zinc-400">→</span>
                </button>
                <a
                  href="https://buymeacoffee.com/sharefy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-4 text-[14px] font-medium text-amber-700 dark:text-amber-300"
                >
                  <span>☕ Support Sharefy</span>
                  <span>↗</span>
                </a>
                <p className="pt-2 text-center text-[12px] text-zinc-500 dark:text-zinc-400">
                  Sharefy Android App · https://sharefy.online
                </p>
              </div>
            )
          ) : roomActive ? (
            <RoomWorkspace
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
            <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-8">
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
                    <p className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
                      Instant 6-character live room
                    </p>
                    <p className="mt-1 text-[12px] text-zinc-500 dark:text-zinc-400">
                      Sync text, code, or files up to 250 MB across your devices.
                    </p>
                    <button
                      onClick={onCreateRoom}
                      disabled={!enabled}
                      className="mt-5 h-12 w-full rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-[14px] font-semibold shadow-[0_8px_24px_-8px_rgb(124_58_237_/_0.6)] disabled:opacity-40 transition"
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
                      className="mt-2 h-12 w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 text-center font-mono text-[18px] font-semibold tracking-[0.25em] uppercase text-zinc-900 outline-none focus:border-violet-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <button
                      type="submit"
                      disabled={!enabled || joinCode.length !== 6}
                      className="mt-3 h-12 w-full rounded-xl bg-zinc-900 text-white text-[14px] font-semibold disabled:opacity-40 dark:bg-white dark:text-zinc-900 transition"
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
                    Send files of any size directly between devices
                  </p>
                </div>
                <span className="text-violet-600 dark:text-violet-300">→</span>
              </button>
            </div>
          )}
        </Suspense>
      </main>

      {/* Bottom Navigation Bar */}
      <nav
        aria-label="App navigation"
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-3 border-t border-zinc-200/80 bg-white/95 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/95"
      >
        <button
          type="button"
          onClick={() => setTab('clipboard')}
          className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium transition ${
            tab === 'clipboard'
              ? 'text-violet-600 dark:text-violet-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <span className="text-[16px] leading-none">📋</span>
          <span className="mt-1">Clipboard</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('localdrop')}
          className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium transition ${
            tab === 'localdrop'
              ? 'text-violet-600 dark:text-violet-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <span className="text-[16px] leading-none">⚡</span>
          <span className="mt-1">Local Drop</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('more')
            setMoreView('menu')
          }}
          className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium transition ${
            tab === 'more'
              ? 'text-violet-600 dark:text-violet-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <span className="text-[16px] leading-none">☰</span>
          <span className="mt-1">More</span>
        </button>
      </nav>
    </div>
  )
}
