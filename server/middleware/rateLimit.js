/**
 * Tiny dependency-free fixed-window rate limiter (per client IP, in memory).
 *
 * Good enough for a single small instance (localhost, a classroom server, or a
 * Cloud Run service capped at a couple of instances). Each instance keeps its
 * own counters, so the effective limit scales with instance count.
 */

/**
 * @param {{ windowMs: number, max: number, name: string, keyFor?: (req: any) => string }} options
 *   max <= 0 disables the limiter. keyFor picks the bucket (default: client IP).
 */
export function createRateLimiter({ windowMs, max, name, keyFor }) {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const hits = new Map();

  // Periodically drop expired buckets so memory stays bounded
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of hits) {
      if (bucket.resetAt <= now) hits.delete(key);
    }
  }, Math.max(windowMs, 10_000));
  sweep.unref?.();

  return function rateLimit(req, res, next) {
    if (!(max > 0)) return next();

    const key = keyFor ? keyFor(req) : req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    let bucket = hits.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      hits.set(key, bucket);
    }
    bucket.count += 1;

    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));

    if (bucket.count > max) {
      const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSec));
      console.warn(JSON.stringify({ event: "rate_limited", limiter: name, retryAfterSec }));
      res.status(429).json({
        ok: false,
        error: "Too many requests — please slow down and try again shortly.",
        fallbackReason: "rate_limited",
        retryAfterSec,
      });
      return;
    }
    next();
  };
}

export function readLimit(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}
