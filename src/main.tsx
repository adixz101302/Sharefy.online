import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import './index.css'
import App from './App'

const rootEl = document.getElementById('root')!
const canHydrate =
  !Capacitor.isNativePlatform() &&
  rootEl.dataset.prerendered === '1' &&
  location.pathname === '/' &&
  !location.search

if (canHydrate) {
  hydrateRoot(
    rootEl,
    <StrictMode>
      <App />
    </StrictMode>,
  )
} else {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
