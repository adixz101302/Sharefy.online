const SALT_LEN = 16
const IV_LEN = 12

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptBuffer(data: ArrayBuffer, password: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN))
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN))
  const key = await deriveKey(password, salt)
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data))
  const out = new Uint8Array(SALT_LEN + IV_LEN + cipher.byteLength)
  out.set(salt, 0)
  out.set(iv, SALT_LEN)
  out.set(cipher, SALT_LEN + IV_LEN)
  return out
}

export async function decryptBuffer(packed: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(packed)
  if (bytes.byteLength < SALT_LEN + IV_LEN + 16) {
    throw new Error('Corrupted encrypted file')
  }
  const salt = bytes.slice(0, SALT_LEN)
  const iv = bytes.slice(SALT_LEN, SALT_LEN + IV_LEN)
  const cipher = bytes.slice(SALT_LEN + IV_LEN)
  const key = await deriveKey(password, salt)
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher)
}
