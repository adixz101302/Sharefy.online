interface R2Bucket {
  list(options?: { cursor?: string; limit?: number }): Promise<{
    objects: { key: string; size: number; uploaded: Date }[]
    truncated: boolean
    cursor?: string
  }>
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
  R2_BUCKET: R2Bucket
}

const MAX_BUCKET_BYTES = 8 * 1024 * 1024 * 1024 // Hard 8 GB cap (stays safely under 10 GB free tier)
const FILE_TTL_MS = 6 * 60 * 60 * 1000 // Auto-expire after 6 hours
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024 // 250 MB per file (use Local Drop for 1 GB+)

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context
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

  // Clean up expired files (>6h) and enforce hard 8 GB bucket cap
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
      { error: 'Free storage pool is currently full. Please use Local Drop (P2P).' },
      { status: 507 },
    )
  }

  const url = new URL(request.url)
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

  return Response.json({ id, name: rawName, encrypted: encrypted === '1' })
}
