import type { IntradaySeries } from '../domain/market-data.js';
import type { Cache } from '../lib/ttl-cache.js';
import type { IntradayQuery, MarketDataProvider } from './market-data-provider.js';

/**
 * Decorator that caches another provider's results. Caching the *promise*
 * (not the value) also de-duplicates concurrent requests for the same symbol,
 * so a burst of traffic results in a single upstream call. Failures are evicted
 * so they are not cached.
 */
export class CachingMarketDataProvider implements MarketDataProvider {
  constructor(
    private readonly inner: MarketDataProvider,
    private readonly cache: Cache<Promise<IntradaySeries>>,
  ) {}

  getIntradaySeries(query: IntradayQuery): Promise<IntradaySeries> {
    const key = `${query.symbol}|${query.interval}|${query.range}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const pending = this.inner.getIntradaySeries(query);
    this.cache.set(key, pending);
    pending.catch(() => {
      // Only evict our own entry; a newer request may have replaced it meanwhile.
      if (this.cache.get(key) === pending) this.cache.delete(key);
    });
    return pending;
  }
}
