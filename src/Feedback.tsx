import { Dispatch, SetStateAction, useState } from 'react'
import { push, ref } from 'firebase/database'
import { db } from './firebase'

// The feedback form saves into Firebase so it lands in the admin panel
// (the secret ?admin=<token> URL the owner books). No email involved.
export const TOPICS = ['General feedback', 'Query / help', 'Bug report', 'Security concern']

export default function Feedback({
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
  const [topic, setTopic] = useState(TOPICS[0])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')

  const submit = async () => {
    if (!message.trim() || status === 'saving') return
    if (!db) {
      setStatus('failed')
      return
    }
    setStatus('saving')
    try {
      const entry: Record<string, unknown> = {
        topic,
        message: message.trim().slice(0, 5000),
        createdAt: Date.now(),
      }
      if (name.trim()) entry.name = name.trim().slice(0, 80)
      if (email.trim()) entry.email = email.trim().slice(0, 200)
      await push(ref(db, 'feedback'), entry)
      setStatus('saved')
    } catch {
      setStatus('failed')
    }
  }

  const inputCls =
    'h-10 w-full rounded-xl border border-zinc-300 bg-white px-3.5 text-[14px] text-zinc-900 ' +
    'placeholder:text-zinc-400 outline-none transition focus:border-zinc-900 ' +
    'dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-300'

  return (
    <div className={dark ? 'dark' : ''}>
      <div className={embedded ? '' : 'min-h-dvh bg-zinc-100 dark:bg-zinc-950 transition-colors'}>
        {!embedded && (
          <nav className="sticky top-0 z-40 border-b border-zinc-200/70 bg-zinc-100/80 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/80">
            <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-5">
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
                <FeedbackThemeIcon dark={dark} />
              </button>
            </div>
          </nav>
        )}

        <section className="mx-auto max-w-3xl px-5 py-14 sm:py-20">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Feedback &amp; queries
          </h1>
          <p className="mt-2 text-[14px] text-zinc-500 dark:text-zinc-400">
            Something not working, or a question about how Sharefy keeps your
            share private? Pick a topic and write a few lines — it goes
            straight to the Sharefy team.
          </p>

          {status === 'saved' ? (
            <div className="mt-8 rounded-2xl border border-emerald-500/40 bg-emerald-50 p-6 text-center dark:bg-emerald-500/10">
              <p className="text-[15px] font-medium text-emerald-700 dark:text-emerald-300">
                Sent — thanks for the feedback.
              </p>
              <p className="mt-1 text-[13px] text-emerald-600/80 dark:text-emerald-400/80">
                {email.trim() ? 'We’ll reply to the email you gave us.' : 'Check back soon.'}
              </p>
              <button
                onClick={onBack}
                className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-medium text-white transition hover:bg-emerald-500"
              >
                Back to Sharefy
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
              className="mt-8 rounded-2xl border border-zinc-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-wrap gap-2">
                {TOPICS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTopic(t)}
                    className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
                      topic === t
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border-zinc-300 text-zinc-500 hover:border-zinc-400 hover:text-zinc-700 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-200'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name (optional)"
                  autoComplete="name"
                  className={inputCls}
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Your email, so we can reply (required)"
                  autoComplete="email"
                  className={inputCls}
                />
              </div>

              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="What’s going on?"
                rows={5}
                className="mt-4 w-full resize-none rounded-xl border border-zinc-300 bg-white px-3.5 py-3 text-[14px] leading-6 text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-300"
              />

              {status === 'failed' && (
                <p className="mt-3 text-[13px] text-red-500 dark:text-red-400">
                  Couldn’t send your message — please try again.
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-4">
                <button
                  type="submit"
                  disabled={!message.trim() || status === 'saving'}
                  className="h-10 rounded-xl bg-violet-600 px-5 text-[14px] font-medium text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {status === 'saving' ? 'Sending…' : 'Send'}
                </button>
              </div>
            </form>
          )}

          {status !== 'saved' && (
            <button
              onClick={onBack}
              className="mt-6 text-[13px] text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              ← Back to Sharefy
            </button>
          )}
        </section>
      </div>
    </div>
  )
}

function FeedbackThemeIcon({ dark }: { dark: boolean }) {
  return dark ? (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4-1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4 1.4" />
    </svg>
  ) : (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  )
}
