const RTDB_BASE = 'https://noted-4you-default-rtdb.asia-southeast1.firebasedatabase.app'
const TTL_MS = 12 * 60 * 60 * 1000

const tabSend = document.getElementById('tab-send')
const tabJoin = document.getElementById('tab-join')
const panelSend = document.getElementById('panel-send')
const panelJoin = document.getElementById('panel-join')
const sendText = document.getElementById('send-text')
const statusEl = document.getElementById('status')
const resultBox = document.getElementById('send-result')
const resultCode = document.getElementById('result-code')
const btnOpenRoom = document.getElementById('btn-open-room')
const joinCodeInput = document.getElementById('join-code')
const joinPreview = document.getElementById('join-preview')
const btnOpenJoined = document.getElementById('btn-open-joined')

let lastCreatedUrl = ''

function setStatus(msg) {
  statusEl.textContent = msg
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

tabSend.addEventListener('click', () => {
  tabSend.classList.add('active')
  tabJoin.classList.remove('active')
  panelSend.classList.remove('hidden')
  panelJoin.classList.add('hidden')
})

tabJoin.addEventListener('click', () => {
  tabJoin.classList.add('active')
  tabSend.classList.remove('active')
  panelJoin.classList.remove('hidden')
  panelSend.classList.add('hidden')
})

document.getElementById('btn-grab-tab').addEventListener('click', () => {
  if (!chrome?.tabs) return
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const url = tabs?.[0]?.url
    if (url) {
      sendText.value = url
      setStatus('Active tab URL grabbed.')
    }
  })
})

document.getElementById('btn-create-room').addEventListener('click', async () => {
  const text = sendText.value
  setStatus('Creating live room...')
  try {
    const code = randomCode()
    const now = Date.now()
    const res = await fetch(`${RTDB_BASE}/rooms/${code}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        updatedAt: now,
        expiresAt: now + TTL_MS,
      }),
    })
    if (!res.ok) throw new Error('Failed to create room')
    lastCreatedUrl = `https://sharefy.online/?room=${code}`
    resultCode.textContent = code
    btnOpenRoom.href = lastCreatedUrl
    resultBox.classList.remove('hidden')
    await navigator.clipboard.writeText(lastCreatedUrl).catch(() => {})
    setStatus('Room created & link copied!')
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Error creating room')
  }
})

document.getElementById('btn-copy-link').addEventListener('click', async () => {
  if (!lastCreatedUrl) return
  await navigator.clipboard.writeText(lastCreatedUrl)
  setStatus('Link copied to clipboard!')
})

document.getElementById('btn-join').addEventListener('click', async () => {
  const code = joinCodeInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (code.length !== 6) {
    setStatus('Enter a valid 6-character code.')
    return
  }
  setStatus('Fetching room...')
  try {
    const res = await fetch(`${RTDB_BASE}/rooms/${code}.json`)
    const data = await res.json()
    if (!data) {
      setStatus(`Room ${code} not found or expired.`)
      joinPreview.value = ''
      return
    }
    joinPreview.value = data.text || ''
    btnOpenJoined.href = `https://sharefy.online/?room=${code}`
    setStatus(`Loaded room ${code}`)
  } catch {
    setStatus('Failed to fetch room.')
  }
})

document.getElementById('btn-copy-fetched').addEventListener('click', async () => {
  if (!joinPreview.value) return
  await navigator.clipboard.writeText(joinPreview.value)
  setStatus('Copied text!')
})
