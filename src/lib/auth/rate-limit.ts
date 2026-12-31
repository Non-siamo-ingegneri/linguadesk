interface RateLimitEntry {
  timestamps: number[];
}

const MAX_STORE_KEYS = 5000;
const store = new Map<string, RateLimitEntry>();

export function checkRateLimit(
  key: string,
  maxRequests = 10,
  windowMs = 60_000,
  options?: { forceEnforce?: boolean }
): { allowed: boolean; retryAfterSeconds: number } {
  if (
    !options?.forceEnforce &&
    (process.env.DISABLE_RATE_LIMIT === 'true' || process.env.NODE_ENV === 'test')
  ) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  if (store.size >= MAX_STORE_KEYS && !store.has(key)) {
    for (const [k, v] of store.entries()) {
      const active = v.timestamps.filter((ts) => now - ts < windowMs);
      if (active.length === 0) store.delete(k);
      if (store.size < MAX_STORE_KEYS) break;
    }
    if (store.size >= MAX_STORE_KEYS) {
      const oldestKey = store.keys().next().value;
      if (oldestKey) store.delete(oldestKey);
    }
  }

  const entry = store.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    store.set(key, entry);
    return { allowed: false, retryAfterSeconds };
  }

  entry.timestamps.push(now);
  store.set(key, entry);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimitStore() {
  store.clear();
}
