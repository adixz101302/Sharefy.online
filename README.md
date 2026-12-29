# Sharefy

**[Try Sharefy Live → https://sharefy.online](https://sharefy.online)** · **[Firefox Extension](https://addons.mozilla.org/en-US/firefox/addon/sharefy-your-online-clipboard/)**

Your clipboard, everywhere. Sharefy is a live bridge between your devices —
copy a link, snippet, code block, note, or a whole document on your phone and
paste it on your PC, or the other way round. It's not just a notepad: whatever
you type, paste, or attach shows up on every other device that opens the same
link, in real time, both ways. Files (PDFs, images, docs — up to 4 MB each)
can be attached to a share so anyone with the link can download them, and text
files (.txt, .md, code, …) are pasted into the note as well so they can be
copied too. No account, no app to install, just a link that stays live as it
changes.

Two modes:

- **Offline** — your text lives in your browser's `localStorage`. Works with no
  setup at all.
- **Live shares** — a 6-character link code syncs your content in real time
  across every device that opens it. Needs a free Firebase project.

## Setup

```bash
npm install
npm run dev
```

Open http://localhost:5173

## Enabling live sync

1. Go to https://console.firebase.google.com and create a project
   (any name; you can skip Analytics).
2. **Build → Realtime Database → Create Database.** Pick a region close to
   your users and start in test mode.
3. **Project settings (gear icon) → General → Your apps → Web app (</>)**.
   Register the app, then copy the `firebaseConfig` object it shows you.
4. Copy `.env.example` to `.env.local` and paste the values in:

   ```bash
   cp .env.example .env.local
   ```

   `VITE_FIREBASE_DATABASE_URL` is the one people miss — it's the
   `https://<project-id>-default-r.firebaseio.com` line.

5. Restart `npm run dev`. Vite only reads `.env*` files at startup.

### Lock down the rules

Test mode is open and expires in 30 days. Replace the Realtime Database rules
with `database.rules.json` from this repo when you're ready:

```bash
npm install -g firebase-tools
firebase login
firebase init database      # point it at this folder
firebase deploy --only database:rules
```

Link codes are the only thing keeping a share private, so a guessed code means
a read. That's fine for passing a URL around; don't put secrets in a share.
Shares self-report an `expiresAt` 12 hours out — add a scheduled cleanup or a
database TTL to actually reclaim them.

## Deploying

The clipboard API and `crypto.randomUUID` both require HTTPS (or localhost).
Any static host works for the frontend — Vercel, Netlify, Cloudflare Pages,
or Firebase Hosting.

```bash
npm run build          # outputs to dist/
```

Set the same `VITE_FIREBASE_*` variables in your host's environment settings.

## Notes on the design

- **Conflict policy** is last-write-wins, with two guards: incoming snapshots
  are ignored while you're mid-keystroke, and nothing is uploaded until the
  first snapshot for that room has arrived — so joining on a slow connection
  can't overwrite the remote note with stale local text.
- **Peer counts** only include devices that connected after your tab opened,
  so a peer orphaned by a crashed tab doesn't show as a phantom person.
- **Link codes** avoid `I O 0 1` so they survive being read aloud or
  hand-copied.
- **Attached files** are stored as base64 under `rooms/<code>/files/<id>` in
  the Realtime Database, capped at 4 MB each — no separate Storage bucket
  needed. Keep an eye on total share size; RTDB rejects writes over ~10 MB
  per node, so a share with many files can hit that.

## Stack

React 19 · Vite 8 · Tailwind CSS 4 · Firebase Realtime Database
