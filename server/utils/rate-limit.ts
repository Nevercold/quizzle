import type { H3Event } from 'h3'

type Bucket = { count: number, resetAt: number }

// Simplification: in-memory is fine for a single instance; move to a shared store when scaling out
const buckets = new Map<string, Bucket>()
let lastSweep = 0

/** Counts a hit. Returns false once the limit for the current window is exceeded. */
export function hitRateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (now - lastSweep > 60_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
    lastSweep = now
  }

  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  bucket.count++
  return bucket.count <= limit
}

export function clientIp(event: H3Event): string {
  return getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
}

/** Throws 429 when the limit for `scope` + client IP is exceeded. */
export function rateLimit(event: H3Event, scope: string, limit: number, windowMs: number) {
  if (!hitRateLimit(`${scope}:${clientIp(event)}`, limit, windowMs)) {
    throw createError({ statusCode: 429, message: 'Zu viele Versuche. Bitte kurz warten.' })
  }
}
