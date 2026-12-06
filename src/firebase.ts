import { initializeApp } from 'firebase/app'
import { getDatabase, type Database } from 'firebase/database'
import { getAuth, type Auth } from 'firebase/auth'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

// Firebase web config is meant to be public — access is controlled by security
// rules, not by hiding these values.
export const firebaseEnabled = Boolean(config.apiKey && config.databaseURL)

export let db: Database | null = null
export let auth: Auth | null = null
if (firebaseEnabled) {
  try {
    const app = initializeApp(config)

    // Optional abuse control: Firebase App Check (reCAPTCHA v3). Attaches an
    // attestation token to every request so the RTDB can reject scripted
    // abuse while humans pass through. Inert unless VITE_RECAPTCHA_SITE_KEY
    // is set at build time AND "Enforce App Check" is enabled on the database
    // in the Firebase console. Without both, requests are unaffected.
    const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY
    if (siteKey) {
      initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey) })
    }

    db = getDatabase(app)
    auth = getAuth(app)
  } catch (err) {
    console.error('[firebase] init failed, falling back to local mode:', err)
    db = null
    auth = null
  }
}
