interface R2ObjectBody {
  body: ReadableStream
  size: number
  uploaded: Date
  httpMetadata?: { contentType?: string; contentDisposition?: string }
  customMetadata?: Record<string, string>
}

interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>
  delete(key: string): Promise<void>
}

interface Env {
  R2_BUCKET: R2Bucket
}

const FILE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

export const onRequestGet = async (context: {
  params: { id: string }
  env: Env
}) => {
  const { params, env } = context
  if (!env.R2_BUCKET) {
    return new Response('R2_BUCKET binding not configured', { status: 500 })
  }

  const obj = await env.R2_BUCKET.get(params.id)
  if (!obj) {
    return new Response('File not found or expired', { status: 404 })
  }

  if (Date.now() - obj.uploaded.getTime() > FILE_TTL_MS) {
    await env.R2_BUCKET.delete(params.id)
    return new Response('File expired', { status: 410 })
  }

  const headers = new Headers()
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'application/octet-stream')
  if (obj.httpMetadata?.contentDisposition) {
    headers.set('Content-Disposition', obj.httpMetadata.contentDisposition)
  }
  headers.set('Content-Length', String(obj.size))

  return new Response(obj.body, { headers })
}
