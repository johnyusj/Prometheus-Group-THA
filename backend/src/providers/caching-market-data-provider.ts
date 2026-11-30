import type { IntradaySeries } from '../domain/market-data.js';
import { memoizeAsync } from '../lib/memoize-async.js';
import type { Cache } from '../lib/ttl-cache.js';
import type { IntradayQuery, MarketDataProvider } from './market-data-provider.js';

/** Decorator that caches (and de-duplicates) another MarketDataProvider's results. */
export class CachingMarketDataProvider implements MarketDataProvider {
  readonly getIntradaySeries: (query: IntradayQuery) => Promise<IntradaySeries>;

  constructor(inner: MarketDataProvider, cache: Cache<Promise<IntradaySeries>>) {
    this.getIntradaySeries = memoizeAsync(
      (query: IntradayQuery) => inner.getIntradaySeries(query),
      ({ symbol, interval, range }) => `${symbol}|${interval}|${range}`,
      cache,
    );
  }
}
