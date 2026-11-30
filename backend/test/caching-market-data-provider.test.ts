import { describe, expect, it, vi } from 'vitest';
import type { IntradaySeries } from '../src/domain/market-data.js';
import { TtlCache } from '../src/lib/ttl-cache.js';
import { CachingMarketDataProvider } from '../src/providers/caching-market-data-provider.js';
import type { MarketDataProvider } from '../src/providers/market-data-provider.js';

const query = { symbol: 'TSLA', interval: '15m', range: '1mo' } as const;
const series: IntradaySeries = { symbol: 'TSLA', exchangeTimezone: 'UTC', bars: [] };

function setup(impl: MarketDataProvider['getIntradaySeries']) {
  let now = 0;
  const inner = { getIntradaySeries: vi.fn(impl) };
  const provider = new CachingMarketDataProvider(inner, new TtlCache(60_000, 10, () => now));
  return { inner, provider, advance: (ms: number) => (now += ms) };
}

describe('CachingMarketDataProvider', () => {
  it('serves repeated requests from cache within the TTL', async () => {
    const { inner, provider, advance } = setup(async () => series);
    await provider.getIntradaySeries(query);
    advance(59_000);
    await provider.getIntradaySeries(query);
    expect(inner.getIntradaySeries).toHaveBeenCalledTimes(1);

    advance(2_000);
    await provider.getIntradaySeries(query);
    expect(inner.getIntradaySeries).toHaveBeenCalledTimes(2);
  });

  it('de-duplicates concurrent requests for the same key', async () => {
    const { inner, provider } = setup(async () => series);
    await Promise.all([provider.getIntradaySeries(query), provider.getIntradaySeries(query)]);
    expect(inner.getIntradaySeries).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const { inner, provider } = setup(async () => {
      throw new Error('boom');
    });
    await expect(provider.getIntradaySeries(query)).rejects.toThrow('boom');
    await expect(provider.getIntradaySeries(query)).rejects.toThrow('boom');
    expect(inner.getIntradaySeries).toHaveBeenCalledTimes(2);
  });
});
