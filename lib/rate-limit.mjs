// A per-process backstop, not a replacement for a shared edge rate limiter.
// When the table is full, fail closed rather than allowing unbounded growth.
export function createRateLimiter(limit, { windowMs = 60_000, maxEntries = 10_000, now = Date.now } = {}) {
  const buckets = new Map();
  return (key) => {
    const time = now();
    const bucket = buckets.get(key);
    if (bucket && time - bucket.startedAt < windowMs) {
      bucket.count += 1;
      return bucket.count > limit;
    }
    if (!bucket && buckets.size >= maxEntries) {
      for (const [entry, value] of buckets) {
        if (time - value.startedAt >= windowMs) buckets.delete(entry);
      }
      if (buckets.size >= maxEntries) return true;
    }
    buckets.set(key, { startedAt: time, count: 1 });
    return false;
  };
}
