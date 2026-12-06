import { initializeApp } from 'firebase/app'
import { getDatabase, type Database } from 'firebase/database'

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
if (firebaseEnabled) {
  try {
    db = getDatabase(initializeApp(config))
  } catch (err) {
    console.error('[firebase] init failed, falling back to local mode:', err)
    db = null
  }
}
