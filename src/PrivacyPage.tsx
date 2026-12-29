import { Dispatch, SetStateAction } from 'react'

export default function PrivacyPage({
    dark,
    setDark,
    onBack,
    onOpenFeedback,
    embedded = false,
}: {
    dark: boolean
    setDark: Dispatch<SetStateAction<boolean>>
    onBack: () => void
    onOpenFeedback: () => void
    embedded?: boolean
}) {
    return (
        <div className={embedded ? '' : 'min-h-dvh bg-zinc-100 dark:bg-zinc-950 transition-colors'}>
            {!embedded && (
                <nav className="sticky top-0 z-40 border-b border-zinc-200/70 bg-zinc-100/80 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/80">
                    <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
                        <a
                            href="/"
                            onClick={(e) => {
                                e.preventDefault()
                                onBack()
                            }}
                            className="sharefy-word text-[22px] leading-none font-bold text-violet-600 dark:text-violet-400"
                        >
                            Sharefy
                        </a>
                        <div className="flex items-center gap-4">
                            <a
                                href="/"
                                onClick={(e) => {
                                    e.preventDefault()
                                    onBack()
                                }}
                                className="text-[13px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition"
                            >
                                ← Back to Sharefy
                            </a>
                            <button
                                onClick={() => setDark((d) => !d)}
                                aria-label="Toggle theme"
                                className="size-8 grid place-items-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition"
                            >
                                {dark ? '☀' : '☾'}
                            </button>
                        </div>
                    </div>
                </nav>
            )}

            <main className={embedded ? 'mx-auto max-w-2xl px-4 py-6' : 'mx-auto max-w-3xl px-5 py-14 sm:py-20'}>
                <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-4xl">
                    Privacy Policy
                </h1>
                <p className="mt-2 text-[13px] text-zinc-500 dark:text-zinc-400">
                    Last updated: December 26, 2026
                </p>

                <div className="mt-8 space-y-6 text-[14px] leading-7 text-zinc-600 dark:text-zinc-300">
                    <section>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                            1. No Accounts, No Personal Data Required
                        </h2>
                        <p className="mt-1.5">
                            Sharefy works without registration, login, or personal profiles. We do not require your
                            name, email address, or phone number to use the live clipboard, file sharing, Local
                            Drop, or the browser extension.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                            2. Temporary Storage &amp; Automatic Expiry
                        </h2>
                        <p className="mt-1.5">
                            Text and metadata in live clipboard rooms are stored temporarily in Firebase Realtime
                            Database so connected devices with the 6-character code can sync in real time, and
                            rooms expire after 12 hours of inactivity. Uploaded files (up to 250 MB) are stored
                            temporarily in Cloudflare R2 and automatically expire and delete after 6 hours.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                            3. Optional End-to-End File Encryption &amp; P2P Local Drop
                        </h2>
                        <p className="mt-1.5">
                            When you set an optional lock password on an uploaded file, it is encrypted in your
                            browser before upload — the password is never sent to our servers. When you use{' '}
                            <strong>Local Drop</strong>, files transfer directly peer-to-peer between your devices
                            over WebRTC without being stored on our file servers.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                            4. Browser Extension Permissions
                        </h2>
                        <p className="mt-1.5">
                            The Sharefy browser extension only reads the active tab URL or clipboard content when
                            you explicitly click to share it. It does not track browsing history or collect
                            background telemetry.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                            5. Local Storage &amp; Analytics
                        </h2>
                        <p className="mt-1.5">
                            Your browser&apos;s <code>localStorage</code> is used solely to remember your theme
                            preference (light/dark) and offline draft note. Aggregate, privacy-preserving page-view
                            metrics may be collected by Cloudflare Web Analytics without cross-site tracking
                            cookies.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                            6. Contact
                        </h2>
                        <p className="mt-1.5">
                            Questions or deletion requests? Email{' '}
                            <a
                                href="mailto:support.sharefy@gmail.com"
                                className="font-medium text-violet-600 underline underline-offset-2 hover:text-violet-500 dark:text-violet-400"
                            >
                                support.sharefy@gmail.com
                            </a>{' '}
                            or reach out via our{' '}
                            <a
                                href="/feedback"
                                onClick={(e) => {
                                    e.preventDefault()
                                    onOpenFeedback()
                                }}
                                className="font-medium text-violet-600 underline underline-offset-2 hover:text-violet-500 dark:text-violet-400"
                            >
                                Feedback &amp; queries page
                            </a>
                            .
                        </p>
                    </section>
                </div>
            </main>
        </div>
    )
}

