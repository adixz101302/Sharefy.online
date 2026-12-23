import { Dispatch, SetStateAction, useEffect, useMemo, useState } from 'react'
import { onValue, ref, remove } from 'firebase/database'
import { GoogleAuthProvider, getAuth, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth'
import { db, firebaseApp } from './firebase'
import type { ShareFile } from './useRoom'

const auth = firebaseApp ? getAuth(firebaseApp) : null

// The Sharefy admin panel. It is NOT linked anywhere in the UI on purpose — you
// open it only via the secret URL (?admin=<token>). The token is baked into the
// public bundle, so this hides the panel from casual browsing, not from someone
// who inspects the source; the truly locked version is Firebase/Google sign-in.
//
// Because all of Sharefy's data lives in RTDB (rooms/ + feedback/), this panel
// is a real ops tool: an overview of everything in the database, the live
// feedback inbox, and a browser for all share rooms with the ability to purge
// them — the manual cleanup the app has no automatic equivalent for.

type Tab = 'overview' | 'feedback' | 'rooms'

interface FeedbackEntry {
  topic?: string
  message?: string
  name?: string
  email?: string
  createdAt?: number
}

// A lean summary of one room — we drop the heavy payloads (full text, base64
// files) after deriving the numbers we display.
interface RoomSummary {
  code: string
  chars: number
  fileCount: number
  fileBytes: number
  peerCount: number
  updatedAt?: number
  expiresAt?: number
}

export default function Admin({
  dark,
  setDark,
  onBack,
}: {
  dark: boolean
  setDark: Dispatch<SetStateAction<boolean>>
  onBack: () => void
}) {
  const [tab, setTab] = useState<Tab>('overview')
  const [entries, setEntries] = useState<Record<string, FeedbackEntry>>({})
  const [rooms, setRooms] = useState<Record<string, RoomSummary>>({})
  const [now, setNow] = useState(Date.now())
  const [feedbackLoading, setFeedbackLoading] = useState(true)
  const [roomsLoading, setRoomsLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('all')
  const [user, setUser] = useState<User | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // tick every second so "time left / ago" labels stay fresh
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  // Track sign-in so the destructive controls are shown only to a signed-in
  // user — the same account the hardened database rules require.
  useEffect(() => {
    if (!auth) return
    // After a redirect-based sign-in, the browser lands back on this page with
    // the result in the URL — pick it up so the auth state updates.
    getRedirectResult(auth).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : 'Google sign-in failed.')
    })
    return onAuthStateChanged(auth, (u) => {
      setUser(u)
      if (u) setError(null)
    }, () => setUser(null))
  }, [])

  const signIn = async () => {
    if (!auth) return
    setAuthBusy(true)
    setError(null)
    const provider = new GoogleAuthProvider()
    try {
      await signInWithPopup(auth, provider)
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code
      if (code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, provider)
      } else {
        setError(e instanceof Error ? e.message : 'Google sign-in failed.')
      }
    } finally {
      setAuthBusy(false)
    }
  }

  useEffect(() => {
    if (!db) {
      setFeedbackLoading(false)
      setRoomsLoading(false)
      return
    }
    const fb = onValue(
      ref(db, 'feedback'),
      (snap) => {
        setEntries((snap.val() ?? {}) as Record<string, FeedbackEntry>)
        setFeedbackLoading(false)
      },
      () => setFeedbackLoading(false),
    )
    const rm = onValue(
      ref(db, 'rooms'),
      (snap) => {
        const raw = (snap.val() ?? {}) as Record<
          string,
          {
            text?: string
            updatedAt?: number
            expiresAt?: number
            peers?: Record<string, { joinedAt?: number }>
            files?: Record<string, Partial<ShareFile>>
          }
        >
        const next: Record<string, RoomSummary> = {}
        for (const [code, r] of Object.entries(raw)) {
          next[code] = {
            code,
            chars: (r.text ?? '').length,
            fileCount: r.files ? Object.keys(r.files).length : 0,
            fileBytes: r.files
              ? Object.values(r.files).reduce((sum, f) => sum + (f.size ?? 0), 0)
              : 0,
            peerCount: r.peers ? Object.keys(r.peers).length : 0,
            updatedAt: r.updatedAt,
            expiresAt: r.expiresAt,
          }
        }
        setRooms(next)
        setRoomsLoading(false)
      },
      () => setRoomsLoading(false),
    )
    return () => {
      fb()
      rm()
    }
  }, [])

  const requireAuth = (action: string): boolean => {
    if (user) return true
    setError(action + ' needs you to be signed in — use the button below.')
    return false
  }

  const purgeRoom = (code: string) => {
    if (!db) return
    if (!requireAuth(`Purging room ${code}`)) return
    if (!window.confirm(`Purge room ${code}? This deletes its note, files, and clears everyone in it.`)) return
    remove(ref(db, `rooms/${code}`)).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : 'Failed to delete room.')
    })
  }
  const purgeAllRooms = () => {
    if (!db || Object.keys(rooms).length === 0) return
    if (!requireAuth('Purging all rooms')) return
    if (!window.confirm(`Purge ALL ${Object.keys(rooms).length} rooms? This cannot be undone.`)) return
    Object.keys(rooms).forEach((c) =>
      remove(ref(db!, `rooms/${c}`)).catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to purge rooms.')
      }),
    )
  }
  const clearAllFeedback = () => {
    if (!db) return
    if (Object.keys(entries).length === 0) return
    if (!requireAuth('Clearing all feedback')) return
    if (!window.confirm('Clear all feedback messages?')) return
    Object.keys(entries).forEach((id) =>
      remove(ref(db!, `feedback/${id}`)).catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to clear feedback.')
      }),
    )
  }
  const removeFeedback = (id: string) => {
    if (!db) return
    if (!requireAuth('Deleting a message')) return
    remove(ref(db, `feedback/${id}`)).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : 'Failed to delete message.')
    })
  }
  const signOutUser = () => {
    if (auth) signOut(auth).catch(() => {})
  }

  const overview = useMemo(() => {
    const live = Object.values(rooms).filter((r) => r.peerCount > 0)
    const expired = Object.values(rooms).filter((r) => r.expiresAt !== undefined && r.expiresAt < now)
    const fileBytes = Object.values(rooms).reduce((s, r) => s + r.fileBytes, 0)
    return {
      roomCount: Object.keys(rooms).length,
      liveCount: live.length,
      expiredCount: expired.length,
      feedbackCount: Object.keys(entries).length,
      fileCount: Object.values(rooms).reduce((s, r) => s + r.fileCount, 0),
      fileBytes,
    }
  }, [rooms, entries, now])

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-dvh bg-zinc-100 dark:bg-zinc-950 transition-colors">
        <nav className="sticky top-0 z-40 border-b border-zinc-200/70 bg-zinc-100/80 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/80">
          <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-5">
            <button
              onClick={onBack}
              className="sharefy-word text-[22px] leading-none font-bold text-violet-600 dark:text-violet-400"
            >
              Sharefy
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="size-8 grid place-items-center rounded-lg text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-900 transition dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <ThemeIcon dark={dark} />
            </button>
          </div>
        </nav>

        <section className="mx-auto max-w-4xl px-5 py-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Admin panel
              </h1>
              <p className="mt-1 text-[14px] text-zinc-500 dark:text-zinc-400">
                {db
                  ? 'Full control over every share and every message in the database.'
                  : 'Firebase isn’t configured, so there’s nothing to manage yet.'}
              </p>
            </div>
            <button
              onClick={onBack}
              className="text-[13px] text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              ← Back to Sharefy
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            {user ? (
              <>
                <span className="flex items-center gap-2 text-[13px] text-zinc-600 dark:text-zinc-300">
                  <span className="size-2 rounded-full bg-emerald-500" />
                  Signed in as <strong className="font-semibold">{user.email}</strong>
                </span>
                <button
                  onClick={signOutUser}
                  className="text-[12px] text-zinc-400 transition hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <span className="text-[13px] text-zinc-500 dark:text-zinc-400">
                  Deleting shares or messages needs your account — sign in with Google to enable it.
                </span>
                <button
                  onClick={signIn}
                  disabled={!auth || authBusy}
                  className="rounded-lg bg-zinc-900 px-3 py-1.5 text-[12px] font-medium text-white transition enabled:hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-zinc-900 dark:enabled:hover:bg-zinc-200"
                >
                  {authBusy ? 'Signing in…' : auth ? 'Sign in with Google' : 'Auth not configured'}
                </button>
              </>
            )}
            {error && (
              <span className="w-full text-[12px] text-amber-600 dark:text-amber-400">{error}</span>
            )}
          </div>

          <div className="mt-6 flex gap-1 rounded-xl bg-zinc-200/60 p-1 dark:bg-zinc-800/60">
            {(['overview', 'feedback', 'rooms'] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                  tab === t
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {t[0].toUpperCase() + t.slice(1)}
                {t === 'feedback' && overview.feedbackCount > 0 && (
                  <span className="ml-1.5 rounded-full bg-violet-500/20 px-1.5 py-0.5 text-[11px] text-violet-600 dark:text-violet-300">
                    {overview.feedbackCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="mt-6">
            {tab === 'overview' && (
              <Overview
                overview={overview}
                rooms={rooms}
                now={now}
                loading={roomsLoading}
                onGoFeedback={() => setTab('feedback')}
                onGoRooms={() => setTab('rooms')}
              />
            )}
            {tab === 'feedback' && (
              <FeedbackPanel
                entries={entries}
                loading={feedbackLoading}
                query={query}
                setQuery={setQuery}
                topic={topic}
                setTopic={setTopic}
                onClearAll={clearAllFeedback}
                onRemove={removeFeedback}
              />
            )}
            {tab === 'rooms' && (
              <RoomsPanel
                rooms={rooms}
                loading={roomsLoading}
                now={now}
                onPurge={purgeRoom}
                onPurgeAll={purgeAllRooms}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

// --- Overview ----------------------------------------------------------------

function Overview({
  overview,
  rooms,
  now,
  loading,
  onGoFeedback,
  onGoRooms,
}: {
  overview: {
    roomCount: number
    liveCount: number
    expiredCount: number
    feedbackCount: number
    fileCount: number
    fileBytes: number
  }
  rooms: Record<string, RoomSummary>
  now: number
  loading: boolean
  onGoFeedback: () => void
  onGoRooms: () => void
}) {
  const tiles = [
    { label: 'Share rooms', value: overview.roomCount, tone: 'zinc' },
    { label: 'Live now', value: overview.liveCount, tone: 'emerald' },
    { label: 'Expired', value: overview.expiredCount, tone: 'amber' },
    { label: 'Messages', value: overview.feedbackCount, tone: 'violet' },
    { label: 'Files', value: overview.fileCount, tone: 'zinc' },
    { label: 'In storage', value: fmtBytes(overview.fileBytes), tone: 'zinc' },
  ] as const

  const topRooms = Object.values(rooms)
    .filter((r) => r.peerCount > 0 || r.chars > 0 || r.fileCount > 0)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 5)

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <div
            key={t.label}
            className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <p className="text-[12px] font-medium text-zinc-400 dark:text-zinc-500">{t.label}</p>
            <p
              className={
                'mt-1.5 text-2xl font-semibold ' +
                (t.tone === 'emerald'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : t.tone === 'amber'
                    ? 'text-amber-600 dark:text-amber-400'
                    : t.tone === 'violet'
                      ? 'text-violet-600 dark:text-violet-400'
                      : 'text-zinc-900 dark:text-zinc-50')
              }
            >
              {t.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          onClick={onGoFeedback}
          className="rounded-xl border border-zinc-300 px-4 py-2 text-[13px] font-medium text-zinc-700 transition hover:bg-zinc-200/60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Open feedback inbox
        </button>
        <button
          onClick={onGoRooms}
          className="rounded-xl border border-zinc-300 px-4 py-2 text-[13px] font-medium text-zinc-700 transition hover:bg-zinc-200/60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Manage rooms
        </button>
      </div>

      {loading ? (
        <p className="mt-8 text-[14px] text-zinc-400 dark:text-zinc-500">Loading…</p>
      ) : topRooms.length === 0 ? (
        <p className="mt-8 text-[14px] text-zinc-400 dark:text-zinc-500">
          Nothing active in the database right now.
        </p>
      ) : (
        <div className="mt-8">
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
            Most active rooms
          </h2>
          <div className="mt-3 space-y-2">
            {topRooms.map((r) => (
              <div
                key={r.code}
                className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[14px] font-semibold tracking-wide text-zinc-900 dark:text-zinc-100">
                    {r.code}
                  </span>
                  {r.peerCount > 0 && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {r.peerCount} in room
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-zinc-400 dark:text-zinc-500">
                  {r.chars > 0 ? `${r.chars.toLocaleString()} chars · ` : ''}
                  {r.fileCount > 0 ? `${r.fileCount} file${r.fileCount === 1 ? '' : 's'} · ` : ''}
                  {r.expiresAt
                    ? r.expiresAt <= now
                      ? `expired ${timeAgo(r.expiresAt, now)}`
                      : `expires ${relTime(r.expiresAt, now)}`
                    : 'no expiry'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// --- Feedback tab ------------------------------------------------------------

const ALL_TOPICS = ['all', 'General feedback', 'Query / help', 'Bug report', 'Security concern']

function FeedbackPanel({
  entries,
  loading,
  query,
  setQuery,
  topic,
  setTopic,
  onClearAll,
  onRemove,
}: {
  entries: Record<string, FeedbackEntry>
  loading: boolean
  query: string
  setQuery: (v: string) => void
  topic: string
  setTopic: (v: string) => void
  onClearAll: () => void
  onRemove: (id: string) => void
}) {
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return Object.entries(entries)
      .filter(([id, f]) => {
        void id
        if (topic !== 'all' && f.topic !== topic) return false
        if (!q) return true
        return [f.message, f.name, f.email, f.topic]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      })
      .sort((a, b) => ((b[1].createdAt ?? 0) - (a[1].createdAt ?? 0)))
  }, [entries, query, topic])

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
          {Object.keys(entries).length} message{Object.keys(entries).length === 1 ? '' : 's'} total.
        </p>
        {Object.keys(entries).length > 0 && (
          <button
            onClick={onClearAll}
            className="rounded-xl border border-red-300 px-3 py-1.5 text-[13px] font-medium text-red-600 transition hover:bg-red-50 dark:border-red-500/50 dark:text-red-400 dark:hover:bg-red-500/10"
          >
            Clear all
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search messages, names, emails…"
          className="h-9 w-full max-w-xs rounded-xl border border-zinc-300 bg-white px-3 text-[13px] text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-300"
        />
        <select
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          className="h-9 rounded-xl border border-zinc-300 bg-white px-2.5 text-[13px] text-zinc-700 outline-none transition dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {ALL_TOPICS.map((t) => (
            <option key={t} value={t}>
              {t === 'all' ? 'All topics' : t}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-5 space-y-3">
        {loading && <p className="text-[14px] text-zinc-400 dark:text-zinc-500">Loading…</p>}
        {!loading && list.length === 0 && (
          <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center dark:border-zinc-700">
            <p className="text-[14px] text-zinc-400 dark:text-zinc-500">
              {Object.keys(entries).length === 0
                ? 'No messages yet. When someone uses the feedback form, it shows up here instantly.'
                : 'No messages match your filter.'}
            </p>
          </div>
        )}
        {list.map(([id, f]) => (
          <FeedbackCard key={id} entry={f} onRemove={() => onRemove(id)} />
        ))}
      </div>
    </div>
  )
}

function FeedbackCard({ entry, onRemove }: { entry: FeedbackEntry; onRemove: () => void }) {
  const [reply, setReply] = useState(false)
  const who = entry.name || entry.email || 'Anonymous'
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
              {entry.topic || 'Feedback'}
            </span>
            <span className="text-[12px] text-zinc-400 dark:text-zinc-500">
              {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : 'unknown time'}
            </span>
          </div>
          <p className="mt-2.5 whitespace-pre-wrap text-[14px] leading-6 text-zinc-800 dark:text-zinc-200">
            {entry.message}
          </p>
          <p className="mt-2.5 text-[13px] text-zinc-500 dark:text-zinc-400">
            From: <span className="text-zinc-700 dark:text-zinc-300">{who}</span>
            {entry.email && (
              <>
                {' · '}
                <a
                  href={`mailto:${entry.email}`}
                  className="underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  {entry.email}
                </a>
              </>
            )}
          </p>
          {reply && entry.email && (
            <a
              href={`mailto:${entry.email}?subject=${encodeURIComponent(`Re: [Sharefy] ${entry.topic}`)}`}
              className="mt-3 inline-block rounded-xl bg-zinc-900 px-3.5 py-2 text-[13px] font-medium text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              Reply by email
            </a>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {entry.email && (
            <button
              onClick={() => setReply((r) => !r)}
              className="text-[12px] text-zinc-400 underline-offset-2 transition hover:text-zinc-900 hover:underline dark:text-zinc-500 dark:hover:text-zinc-100"
            >
              {reply ? 'Cancel' : 'Reply'}
            </button>
          )}
          <button
            onClick={onRemove}
            title="Delete this message"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    </div>
  )
}

// --- Rooms tab ---------------------------------------------------------------

function RoomsPanel({
  rooms,
  loading,
  now,
  onPurge,
  onPurgeAll,
}: {
  rooms: Record<string, RoomSummary>
  loading: boolean
  now: number
  onPurge: (code: string) => void
  onPurgeAll: () => void
}) {
  const [query, setQuery] = useState('')

  const list = useMemo(() => {
    const q = query.trim().toUpperCase()
    return Object.values(rooms)
      .filter((r) => !q || r.code.includes(q))
      .sort((a, b) => {
        // expired first (oldest expiry), then by last activity
        if (a.expiresAt !== undefined && b.expiresAt !== undefined && a.expiresAt !== b.expiresAt) {
          const aExp = a.expiresAt < now
          const bExp = b.expiresAt < now
          if (aExp !== bExp) return aExp ? -1 : 1
        }
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      })
  }, [rooms, query, now])

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter rooms by code…"
            className="h-9 rounded-xl border border-zinc-300 bg-white px-3 text-[13px] text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-300"
          />
        </div>
        {Object.keys(rooms).length > 0 && (
          <button
            onClick={onPurgeAll}
            className="rounded-xl border border-red-300 px-3 py-1.5 text-[13px] font-medium text-red-600 transition hover:bg-red-50 dark:border-red-500/50 dark:text-red-400 dark:hover:bg-red-500/10"
          >
            Purge all ({Object.keys(rooms).length})
          </button>
        )}
      </div>

      <div className="mt-4 space-y-2">
        {loading && <p className="text-[14px] text-zinc-400 dark:text-zinc-500">Loading…</p>}
        {!loading && list.length === 0 && (
          <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center dark:border-zinc-700">
            <p className="text-[14px] text-zinc-400 dark:text-zinc-500">
              {Object.keys(rooms).length === 0
                ? 'No rooms in the database yet.'
                : 'No rooms match your filter.'}
            </p>
          </div>
        )}
        {list.map((r) => {
          const expired = r.expiresAt !== undefined && r.expiresAt < now
          return (
            <div
              key={r.code}
              className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[15px] font-semibold tracking-wide text-zinc-900 dark:text-zinc-100">
                    {r.code}
                  </span>
                  {r.peerCount > 0 ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {r.peerCount} live
                    </span>
                  ) : expired ? (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      expired
                    </span>
                  ) : (
                    <span className="rounded-full bg-zinc-500/15 px-2 py-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      idle
                    </span>
                  )}
                </div>
                <button
                  onClick={() => onPurge(r.code)}
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-red-500 transition hover:bg-red-50 dark:hover:bg-red-500/10"
                >
                  <TrashIcon /> Purge
                </button>
              </div>
              <div className="mt-2 text-[12px] text-zinc-400 dark:text-zinc-500">
                {r.chars > 0 ? `${r.chars.toLocaleString()} chars · ` : ''}
                {r.fileCount > 0 ? `${r.fileCount} file${r.fileCount === 1 ? '' : 's'} (${fmtBytes(r.fileBytes)}) · ` : ''}
                {r.updatedAt ? `updated ${timeAgo(r.updatedAt, now)} · ` : ''}
                {r.expiresAt
                  ? expired
                    ? 'expired'
                    : `expires ${relTime(r.expiresAt, now)}`
                  : 'no expiry set'}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// --- helpers -----------------------------------------------------------------

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function timeAgo(ts: number, now: number): string {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

function relTime(ts: number, now: number): string {
  const diff = ts - now
  if (diff <= 0) return 'expired'
  const m = Math.floor(diff / 60000)
  if (m < 60) return `in ${m}m`
  const h = Math.floor(diff / 3600000)
  if (h < 24) return `in ${h}h ${m % 60 > 0 ? `${m % 60}m` : ''}`.trim()
  return `in ${Math.floor(h / 24)}d`
}

function TrashIcon() {
  return (
    <svg
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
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
