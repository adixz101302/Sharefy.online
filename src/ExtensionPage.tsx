import { Dispatch, SetStateAction } from 'react'

export default function ExtensionPage({
  dark,
  setDark,
  onBack,
  onOpenLocalDrop,
}: {
  dark: boolean
  setDark: Dispatch<SetStateAction<boolean>>
  onBack: () => void
  onOpenLocalDrop: () => void
}) {
  return (
    <div className="min-h-dvh bg-zinc-100 dark:bg-zinc-950 transition-colors">
      <nav className="sticky top-0 z-40 border-b border-zinc-200/70 bg-zinc-100/80 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/80">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <button
            onClick={onBack}
            className="sharefy-word text-[22px] leading-none font-bold text-violet-600 dark:text-violet-400"
          >
            Sharefy
          </button>
          <div className="flex items-center gap-4">
            <button
              onClick={onOpenLocalDrop}
              className="text-[13px] font-medium text-violet-600 hover:text-violet-500 dark:text-violet-400 transition"
            >
              Local Drop
            </button>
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

      <main className="mx-auto max-w-6xl px-5 py-12 sm:py-16">
        {/* Hero Card */}
        <section className="relative overflow-hidden rounded-3xl border border-zinc-200/90 bg-white/90 p-7 shadow-sm backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/90 sm:p-10">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-violet-700 dark:text-violet-300">
                BROWSER EXTENSION · MANIFEST V3
              </span>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-4xl">
                Sharefy Right in Your Browser Toolbar
              </h1>
              <p className="mt-4 text-[15px] leading-7 text-zinc-600 dark:text-zinc-400">
                Send your active tab URL, code snippets, or text to any device in one click, or
                fetch a 6-character Sharefy room right from the popup — zero accounts required.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="https://addons.mozilla.org/en-US/firefox/addon/sharefy-your-online-clipboard/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 text-[14px] font-medium text-white shadow-[0_8px_24px_-8px_rgb(124_58_237_/_0.6)] hover:from-violet-500 hover:to-indigo-500 transition"
                >
                  Install for Firefox ↗
                </a>
                <a
                  href="/sharefy-extension.zip"
                  download="sharefy-extension.zip"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-300 px-5 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 transition"
                >
                  ↓ Download .zip (Chrome/Edge)
                </a>
                <span className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-[13px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                  Chrome Web Store · Coming Soon
                </span>
              </div>
              <p className="mt-3 text-[12px] text-zinc-500 dark:text-zinc-400">
                Works on Chrome, Edge, Brave, and Firefox (Manifest V3).
              </p>
            </div>

            {/* Interactive Popup Mockup */}
            <div className="lg:col-span-6 flex justify-center">
              <div className="w-full max-w-[360px] rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-zinc-100 shadow-2xl">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img src="/favicon.png" alt="Sharefy" className="size-7 rounded-lg" />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[14px] font-bold">Sharefy</span>
                        <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                          Live Sync
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400">Your clipboard, everywhere</p>
                    </div>
                  </div>
                  <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-violet-300">
                    Local Drop ↗
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1 text-[12px] font-semibold">
                  <div className="rounded-lg bg-zinc-800 py-1.5 text-center text-white">Send</div>
                  <div className="py-1.5 text-center text-zinc-400">Join Code</div>
                </div>

                <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-[12px] text-zinc-400">
                  https://sharefy.online/
                  <div className="mt-8 text-[11px] text-zinc-500">Ready to share across devices…</div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-[12px] font-semibold">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-center text-zinc-200">
                    Grab Active Tab URL
                  </div>
                  <div className="rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 py-2 text-center text-white">
                    Create Share Link →
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How to Install */}
        <section className="mt-12">
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Install in 30 Seconds
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
                  Chrome / Edge / Brave
                </h3>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Web Store Coming Soon
                </span>
              </div>
              <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-[13px] text-zinc-600 dark:text-zinc-400">
                <li>Download and unzip <code>sharefy-extension.zip</code>.</li>
                <li>Open <code>chrome://extensions</code> (or <code>edge://extensions</code>).</li>
                <li>Enable <strong>Developer mode</strong> (top right).</li>
                <li>Click <strong>Load unpacked</strong> and select the unzipped folder.</li>
              </ol>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
                  Firefox
                </h3>
                <a
                  href="https://addons.mozilla.org/en-US/firefox/addon/sharefy-your-online-clipboard/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300 transition"
                >
                  Live on Add-ons ↗
                </a>
              </div>
              <p className="mt-3 text-[13px] leading-6 text-zinc-600 dark:text-zinc-400">
                Install directly in one click from{' '}
                <a
                  href="https://addons.mozilla.org/en-US/firefox/addon/sharefy-your-online-clipboard/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-violet-600 underline underline-offset-2 hover:text-violet-500 dark:text-violet-400"
                >
                  Firefox Add-ons
                </a>
                , or load manually from <code>sharefy-extension.zip</code> via{' '}
                <code>about:debugging</code>.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
