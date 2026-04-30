// NOTE: In-memory rate limit. Effective for single-process dev / small personal deploys.
// On Vercel serverless, each instance has its own memory — concurrent invocations are not
// coordinated. For real production, swap this for Upstash Redis or Vercel KV.

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 10;

const buckets = new Map<string, number[]>();

export function rateLimit(key: string): boolean {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((t) => now - t < WINDOW_MS);

  if (recent.length >= MAX_REQUESTS) {
    buckets.set(key, recent);
    return false;
  }

  recent.push(now);
  buckets.set(key, recent);

  // Opportunistic cleanup to prevent unbounded growth.
  if (buckets.size > 1000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= WINDOW_MS)) buckets.delete(k);
    }
  }

  return true;
}
