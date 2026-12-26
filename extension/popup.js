const RTDB_BASE = 'https://noted-4you-default-rtdb.asia-southeast1.firebasedatabase.app'
const UPLOAD_API = 'https://sharefy.online/api/upload'
const TTL_MS = 12 * 60 * 60 * 1000
const MAX_FILE_BYTES = 250 * 1024 * 1024

const extApi = typeof browser !== 'undefined' ? browser : chrome

const tabSend = document.getElementById('tab-send')
const tabJoin = document.getElementById('tab-join')
const tabRecent = document.getElementById('tab-recent')
const panelSend = document.getElementById('panel-send')
const panelJoin = document.getElementById('panel-join')
const panelRecent = document.getElementById('panel-recent')

const subText = document.getElementById('sub-text')
const subFile = document.getElementById('sub-file')
const sendTextWrap = document.getElementById('send-text-wrap')
const sendFileWrap = document.getElementById('send-file-wrap')

const sendText = document.getElementById('send-text')
const fileInput = document.getElementById('file-input')
const fileLabel = document.getElementById('file-label')
const btnUploadFile = document.getElementById('btn-upload-file')
const dropZone = document.getElementById('drop-zone')

const statusEl = document.getElementById('status')
const resultBox = document.getElementById('send-result')
const resultCode = document.getElementById('result-code')
const qrBox = document.getElementById('qr-box')
const btnOpenRoom = document.getElementById('btn-open-room')
const joinCodeInput = document.getElementById('join-code')
const joinPreview = document.getElementById('join-preview')
const joinFiles = document.getElementById('join-files')
const btnOpenJoined = document.getElementById('btn-open-joined')
const recentList = document.getElementById('recent-list')
const btnTheme = document.getElementById('btn-theme')

let lastCreatedUrl = ''
let selectedFile = null

function setStatus(msg) {
  statusEl.textContent = msg
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

// Lightweight deterministic visual code badge (zero external CDN)
function renderCodeBadge(text) {
  qrBox.innerHTML = ''
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 21 21')
  svg.setAttribute('width', '56')
  svg.setAttribute('height', '56')
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const isCorner = (x < 6 && y < 6) || (x > 14 && y < 6) || (x < 6 && y > 14)
      const bit = isCorner ? (x % 5 === 0 || y % 5 === 0 || (x > 1 && x < 4 && y > 1 && y < 4)) : (((hash >> ((x + y) % 24)) ^ (x * 7 + y * 13)) & 1)
      if (bit) {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
        r.setAttribute('x', String(x))
        r.setAttribute('y', String(y))
        r.setAttribute('width', '1')
        r.setAttribute('height', '1')
        r.setAttribute('fill', '#18181b')
        svg.appendChild(r)
      }
    }
  }
  qrBox.appendChild(svg)
}

async function saveRecent(code, label) {
  try {
    const data = await extApi.storage.local.get(['recent'])
    const list = Array.isArray(data.recent) ? data.recent : []
    const next = [{ code, label: label.slice(0, 40), ts: Date.now() }, ...list.filter((r) => r.code !== code)].slice(0, 6)
    await extApi.storage.local.set({ recent: next })
  } catch {
    // ignore storage errors
  }
}

async function loadRecent() {
  recentList.innerHTML = ''
  try {
    const data = await extApi.storage.local.get(['recent'])
    const list = Array.isArray(data.recent) ? data.recent : []
    recentList.textContent = ''
    if (!list.length) {
      const empty = document.createElement('div')
      empty.className = 'label'
      empty.style.textAlign = 'center'
      empty.style.padding = '16px'
      empty.textContent = 'No recent rooms yet.'
      recentList.appendChild(empty)
      return
    }
    list.forEach((item) => {
      const row = document.createElement('div')
      row.className = 'recent-item'

      const nameDiv = document.createElement('div')
      nameDiv.className = 'file-name'
      const strong = document.createElement('strong')
      strong.textContent = String(item.code || '')
      nameDiv.appendChild(strong)
      nameDiv.appendChild(document.createTextNode(` · ${item.label || 'Clipboard'}`))

      const actions = document.createElement('div')
      actions.style.display = 'flex'
      actions.style.gap = '4px'
      const link = document.createElement('a')
      link.className = 'mini-btn'
      link.href = `https://sharefy.online/?room=${encodeURIComponent(String(item.code || ''))}`
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = 'Open'
      actions.appendChild(link)

      row.append(nameDiv, actions)
      recentList.appendChild(row)
    })
  } catch {
    recentList.textContent = ''
    const err = document.createElement('div')
    err.className = 'label'
    err.textContent = 'Unable to load history.'
    recentList.appendChild(err)
  }
}

// Theme init
extApi.storage?.local.get(['theme']).then((res) => {
  if (res?.theme === 'light') {
    document.body.classList.add('light')
    btnTheme.textContent = '☾'
  }
}).catch(() => {})

btnTheme.addEventListener('click', () => {
  const isLight = document.body.classList.toggle('light')
  btnTheme.textContent = isLight ? '☾' : '☀'
  extApi.storage?.local.set({ theme: isLight ? 'light' : 'dark' }).catch(() => {})
})

function switchMainTab(active) {
  ;[tabSend, tabJoin, tabRecent].forEach((t) => t.classList.remove('active'))
  ;[panelSend, panelJoin, panelRecent].forEach((p) => p.classList.add('hidden'))
  if (active === 'send') {
    tabSend.classList.add('active')
    panelSend.classList.remove('hidden')
  } else if (active === 'join') {
    tabJoin.classList.add('active')
    panelJoin.classList.remove('hidden')
  } else {
    tabRecent.classList.add('active')
    panelRecent.classList.remove('hidden')
    void loadRecent()
  }
}

tabSend.addEventListener('click', () => switchMainTab('send'))
tabJoin.addEventListener('click', () => switchMainTab('join'))
tabRecent.addEventListener('click', () => switchMainTab('recent'))

subText.addEventListener('click', () => {
  subText.classList.add('active')
  subFile.classList.remove('active')
  sendTextWrap.classList.remove('hidden')
  sendFileWrap.classList.add('hidden')
})

subFile.addEventListener('click', () => {
  subFile.classList.add('active')
  subText.classList.remove('active')
  sendFileWrap.classList.remove('hidden')
  sendTextWrap.classList.add('hidden')
})

document.getElementById('btn-grab-tab').addEventListener('click', () => {
  extApi.tabs?.query({ active: true, currentWindow: true }, (tabs) => {
    const url = tabs?.[0]?.url
    if (url && /^https?:\/\//i.test(url)) {
      sendText.value = url
      setStatus('Active tab URL grabbed.')
    } else if (url) {
      setStatus('Cannot grab internal browser page URL.')
    } else {
      setStatus('No active tab URL found.')
    }
  })
})

function showCreatedRoom(code, label) {
  lastCreatedUrl = `https://sharefy.online/?room=${code}`
  resultCode.textContent = code
  btnOpenRoom.href = lastCreatedUrl
  renderCodeBadge(lastCreatedUrl)
  resultBox.classList.remove('hidden')
  void saveRecent(code, label)
  navigator.clipboard?.writeText(lastCreatedUrl).catch(() => {})
}

document.getElementById('btn-create-room').addEventListener('click', async () => {
  const text = sendText.value
  setStatus('Creating live room...')
  try {
    const code = randomCode()
    const now = Date.now()
    const res = await fetch(`${RTDB_BASE}/rooms/${code}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, updatedAt: now, expiresAt: now + TTL_MS }),
    })
    if (!res.ok) throw new Error('Failed to create room')
    showCreatedRoom(code, text || 'Text note')
    setStatus('Room created & link copied!')
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Error creating room')
  }
})

function handleFileSelect(f) {
  if (!f) return
  if (f.size > MAX_FILE_BYTES) {
    setStatus('File exceeds 250 MB — use Local Drop for larger files.')
    selectedFile = null
    btnUploadFile.disabled = true
    return
  }
  selectedFile = f
  const sizeLabel = f.size >= 1024 * 1024 ? `${(f.size / (1024 * 1024)).toFixed(1)} MB` : `${(f.size / 1024).toFixed(1)} KB`
  fileLabel.textContent = `${f.name} (${sizeLabel})`
  btnUploadFile.disabled = false
  setStatus('')
}

fileInput.addEventListener('change', (e) => handleFileSelect(e.target.files?.[0]))
dropZone.addEventListener('dragover', (e) => e.preventDefault())
dropZone.addEventListener('drop', (e) => {
  e.preventDefault()
  handleFileSelect(e.dataTransfer?.files?.[0])
})

btnUploadFile.addEventListener('click', async () => {
  if (!selectedFile) return
  setStatus('Uploading file...')
  btnUploadFile.disabled = true
  try {
    const qs = new URLSearchParams({ name: selectedFile.name.slice(0, 200), encrypted: '0' })
    const upRes = await fetch(`${UPLOAD_API}?${qs.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': selectedFile.type || 'application/octet-stream' },
      body: selectedFile,
    })
    if (!upRes.ok) {
      const err = await upRes.json().catch(() => ({}))
      throw new Error(err.error || 'Upload failed')
    }
    const uploaded = await upRes.json()
    const code = randomCode()
    const now = Date.now()
    const fileId = `f_${now}`
    const res = await fetch(`${RTDB_BASE}/rooms/${code}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: '',
        updatedAt: now,
        expiresAt: now + TTL_MS,
        files: {
          [fileId]: {
            id: fileId,
            name: selectedFile.name,
            size: selectedFile.size,
            mime: selectedFile.type || 'application/octet-stream',
            r2Key: uploaded.id,
            encrypted: false,
            addedAt: now,
          },
        },
      }),
    })
    if (!res.ok) throw new Error('Failed to save room')
    showCreatedRoom(code, selectedFile.name)
    setStatus('File uploaded & link copied!')
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Upload error')
  } finally {
    btnUploadFile.disabled = false
  }
})

document.getElementById('btn-copy-link').addEventListener('click', async () => {
  if (!lastCreatedUrl) return
  try {
    await navigator.clipboard.writeText(lastCreatedUrl)
    setStatus('Link copied to clipboard!')
  } catch {
    setStatus('Clipboard access blocked — use Open Room.')
  }
})

document.getElementById('btn-join').addEventListener('click', async () => {
  const code = joinCodeInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (code.length !== 6) {
    setStatus('Enter a valid 6-character code.')
    return
  }
  setStatus('Fetching room...')
  joinFiles.innerHTML = ''
  joinFiles.classList.add('hidden')
  try {
    const res = await fetch(`${RTDB_BASE}/rooms/${code}.json`)
    const data = await res.json()
    if (!data || (data.expiresAt && data.expiresAt < Date.now())) {
      setStatus(`Room ${code} not found or expired.`)
      joinPreview.value = ''
      return
    }
    joinPreview.value = data.text || ''
    btnOpenJoined.href = `https://sharefy.online/?room=${code}`
    void saveRecent(code, data.text || 'Joined room')

    if (data.files && typeof data.files === 'object') {
      const entries = Object.values(data.files)
      if (entries.length) {
        joinFiles.classList.remove('hidden')
        entries.forEach((f) => {
          const item = document.createElement('div')
          item.className = 'file-item'
          const name = document.createElement('span')
          name.className = 'file-name'
          name.textContent = f.name || 'file'
          const dl = document.createElement('button')
          dl.className = 'mini-btn'
          dl.textContent = 'Download'
          dl.onclick = () => {
            if (f.encrypted) {
              window.open(`https://sharefy.online/?room=${encodeURIComponent(code)}`, '_blank', 'noopener,noreferrer')
              setStatus('Password-locked file — open in web to decrypt.')
              return
            }
            if (f.r2Key) {
              window.open(`https://sharefy.online/api/file/${encodeURIComponent(f.r2Key)}`, '_blank', 'noopener,noreferrer')
              return
            }
            if (!f.data) {
              setStatus('File data unavailable.')
              return
            }
            const bin = atob(f.data)
            const bytes = new Uint8Array(bin.length)
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
            const blob = new Blob([bytes], { type: f.mime || 'application/octet-stream' })
            const a = document.createElement('a')
            a.href = URL.createObjectURL(blob)
            a.download = f.name || 'file'
            a.click()
            URL.revokeObjectURL(a.href)
          }
          item.append(name, dl)
          joinFiles.appendChild(item)
        })
      }
    }
    setStatus(`Loaded room ${code}`)
  } catch {
    setStatus('Failed to fetch room.')
  }
})

document.getElementById('btn-copy-fetched').addEventListener('click', async () => {
  if (!joinPreview.value) return
  try {
    await navigator.clipboard.writeText(joinPreview.value)
    setStatus('Copied text!')
  } catch {
    joinPreview.select()
    document.execCommand('copy')
    setStatus('Copied text!')
  }
})
