const RTDB_BASE = 'https://noted-4you-default-rtdb.asia-southeast1.firebasedatabase.app'
const TTL_MS = 12 * 60 * 60 * 1000

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'sharefy-send-selection',
    title: 'Send selection / link to Sharefy',
    contexts: ['selection', 'link', 'page'],
  })
})

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'sharefy-send-selection') return
  const text = info.selectionText || info.linkUrl || tab?.url || ''
  if (!text) return

  const code = randomCode()
  const now = Date.now()
  try {
    const res = await fetch(`${RTDB_BASE}/rooms/${code}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        updatedAt: now,
        expiresAt: now + TTL_MS,
      }),
    })
    if (!res.ok) return
    const url = `https://sharefy.online/?room=${code}`
    chrome.tabs.create({ url })
  } catch {
    // ignore network failure in background
  }
})
