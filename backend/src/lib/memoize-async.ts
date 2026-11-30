import type { Cache } from './ttl-cache.js';

/**
 * Wraps an async function with a cache of its *promises*. Caching the promise
 * (not the value) also de-duplicates concurrent calls with the same key, so a
 * burst of traffic results in a single upstream call. Rejections are evicted so
 * failures are never cached.
 */
export function memoizeAsync<Args extends unknown[], V>(
  fn: (...args: Args) => Promise<V>,
  keyOf: (...args: Args) => string,
  cache: Cache<Promise<V>>,
): (...args: Args) => Promise<V> {
  return (...args) => {
    const key = keyOf(...args);
    const cached = cache.get(key);
    if (cached) return cached;

    const pending = fn(...args);
    cache.set(key, pending);
    pending.catch(() => {
      // Only evict our own entry; a newer call may have replaced it meanwhile.
      if (cache.get(key) === pending) cache.delete(key);
    });
    return pending;
  };
}
