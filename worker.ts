interface R2ObjectBody {
  body: ReadableStream
  size: number
  uploaded: Date
  httpMetadata?: { contentType?: string; contentDisposition?: string }
  customMetadata?: Record<string, string>
}

interface R2Bucket {
  list(options?: { cursor?: string; limit?: number }): Promise<{
    objects: { key: string; size: number; uploaded: Date }[]
    truncated: boolean
    cursor?: string
  }>
  get(key: string): Promise<R2ObjectBody | null>
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | string | null,
    options?: {
      httpMetadata?: { contentType?: string; contentDisposition?: string }
      customMetadata?: Record<string, string>
    },
  ): Promise<unknown>
  delete(keys: string | string[]): Promise<void>
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  R2_BUCKET: R2Bucket
}

const MAX_BUCKET_BYTES = 8 * 1024 * 1024 * 1024 // Hard 8 GB cap (under 10 GB free tier)
const FILE_TTL_MS = 6 * 60 * 60 * 1000 // 6-hour auto-expiry
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024 // 250 MB per file

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    const origin = request.headers.get('origin')
    const allowedOrigin =
      !origin ||
      origin === 'https://sharefy.online' ||
      origin === 'https://www.sharefy.online' ||
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost' ||
      origin.startsWith('chrome-extension://') ||
      origin.startsWith('moz-extension://')
    const corsHeaders: Record<string, string> =
      origin && allowedOrigin
        ? {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
          }
        : {}

    if (url.pathname.startsWith('/api/') && request.method === 'OPTIONS') {
      if (!allowedOrigin) return new Response('Forbidden origin', { status: 403 })
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    // POST /api/upload
    if (url.pathname === '/api/upload' && request.method === 'POST') {
      if (!allowedOrigin) {
        return Response.json({ error: 'Forbidden origin' }, { status: 403 })
      }
      if (!env.R2_BUCKET) {
        return Response.json({ error: 'R2_BUCKET binding not configured' }, { status: 500 })
      }
      const contentLength = Number(request.headers.get('content-length') || 0)
      if (contentLength > MAX_UPLOAD_BYTES) {
        return Response.json(
          { error: 'File exceeds 250 MB limit. Use Local Drop (P2P) for larger files.' },
          { status: 413 },
        )
      }

      const now = Date.now()
      let totalBytes = 0
      const expiredKeys: string[] = []
      let cursor: string | undefined

      do {
        const page = await env.R2_BUCKET.list({ cursor, limit: 500 })
        for (const obj of page.objects) {
          if (now - obj.uploaded.getTime() > FILE_TTL_MS) {
            expiredKeys.push(obj.key)
          } else {
            totalBytes += obj.size
          }
        }
        cursor = page.truncated ? page.cursor : undefined
      } while (cursor)

      if (expiredKeys.length > 0) {
        await env.R2_BUCKET.delete(expiredKeys)
      }

      if (totalBytes + contentLength > MAX_BUCKET_BYTES) {
        return Response.json(
          { error: 'Free storage pool is full. Please use Local Drop (P2P).' },
          { status: 507 },
        )
      }

      const rawName = (url.searchParams.get('name') || 'file').replace(/[^\w.\- ]/g, '_').slice(0, 120)
      const encrypted = url.searchParams.get('encrypted') === '1' ? '1' : '0'
      const id = `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const mime = request.headers.get('content-type') || 'application/octet-stream'

      await env.R2_BUCKET.put(id, request.body, {
        httpMetadata: {
          contentType: mime,
          contentDisposition: `attachment; filename="${rawName}"`,
        },
        customMetadata: {
          name: rawName,
          encrypted,
          uploadedAt: String(now),
        },
      })

      return Response.json(
        { id, name: rawName, encrypted: encrypted === '1' },
        { headers: corsHeaders },
      )
    }

    // GET /api/file/:id
    if (url.pathname.startsWith('/api/file/') && request.method === 'GET') {
      if (!env.R2_BUCKET) {
        return new Response('R2_BUCKET binding not configured', { status: 500 })
      }
      const id = url.pathname.slice('/api/file/'.length)
      if (!id) return new Response('Missing file ID', { status: 400 })

      const obj = await env.R2_BUCKET.get(id)
      if (!obj) return new Response('File not found or expired', { status: 404 })

      if (Date.now() - obj.uploaded.getTime() > FILE_TTL_MS) {
        await env.R2_BUCKET.delete(id)
        return new Response('File expired', { status: 410 })
      }

      const headers = new Headers(corsHeaders)
      headers.set('Content-Type', obj.httpMetadata?.contentType || 'application/octet-stream')
      if (obj.httpMetadata?.contentDisposition) {
        headers.set('Content-Disposition', obj.httpMetadata.contentDisposition)
      }
      headers.set('Content-Length', String(obj.size))
      return new Response(obj.body, { headers })
    }

    // Everything else -> static assets (Vite build in dist/)
    return env.ASSETS.fetch(request)
  },
}
