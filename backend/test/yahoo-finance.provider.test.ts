import { describe, expect, it, vi } from 'vitest';
import {
  SymbolNotFoundError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from '../src/domain/errors.js';
import type { IntradayQuery } from '../src/providers/market-data-provider.js';
import { YahooFinanceProvider } from '../src/providers/yahoo/yahoo-finance.provider.js';
import { YahooHttpClient } from '../src/providers/yahoo/yahoo-http-client.js';

const query: IntradayQuery = { symbol: 'TSLA', interval: '15m', range: '1mo' };

function providerReturning(response: Response | Promise<Response>) {
  const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => response);
  const provider = new YahooFinanceProvider(
    new YahooHttpClient({
      baseUrl: 'https://example.test',
      timeoutMs: 1000,
      userAgent: 'test-agent',
      fetchFn,
    }),
  );
  return { provider, fetchFn };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

const okBody = {
  chart: {
    error: null,
    result: [
      {
        meta: { symbol: 'TSLA', exchangeTimezoneName: 'America/New_York' },
        timestamp: [1_000, 2_000, 3_000],
        indicators: {
          quote: [{ low: [1, null, 3], high: [2, 5, 4], volume: [10, 20, null] }],
        },
      },
    ],
  },
};

describe('YahooFinanceProvider', () => {
  it('requests the chart endpoint with the right parameters and User-Agent', async () => {
    const { provider, fetchFn } = providerReturning(json(okBody));
    await provider.getIntradaySeries({ ...query, symbol: '^GSPC' });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe(
      'https://example.test/v8/finance/chart/%5EGSPC?interval=15m&range=1mo&includePrePost=false',
    );
    expect(new Headers(init?.headers).get('User-Agent')).toBe('test-agent');
  });

  it('maps the response to bars, skipping bars with null prices', async () => {
    const { provider } = providerReturning(json(okBody));
    const series = await provider.getIntradaySeries(query);

    expect(series).toEqual({
      symbol: 'TSLA',
      exchangeTimezone: 'America/New_York',
      bars: [
        { timestamp: 1_000_000, low: 1, high: 2, volume: 10 },
        { timestamp: 3_000_000, low: 3, high: 4, volume: 0 },
      ],
    });
  });

  it('returns an empty series when the symbol has no trades in range', async () => {
    const body = structuredClone(okBody);
    delete (body.chart.result[0] as { timestamp?: unknown }).timestamp;
    body.chart.result[0]!.indicators.quote = [{}] as never;
    const { provider } = providerReturning(json(body));

    expect((await provider.getIntradaySeries(query)).bars).toEqual([]);
  });

  it('throws SymbolNotFoundError on Yahoo 404', async () => {
    const { provider } = providerReturning(
      json(
        { chart: { result: null, error: { code: 'Not Found', description: 'No data found' } } },
        404,
      ),
    );
    await expect(provider.getIntradaySeries(query)).rejects.toBeInstanceOf(SymbolNotFoundError);
  });

  it('throws UpstreamUnavailableError on non-OK responses', async () => {
    const { provider } = providerReturning(new Response('Too Many Requests', { status: 429 }));
    await expect(provider.getIntradaySeries(query)).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });

  it('throws UpstreamUnavailableError when the payload shape is unexpected', async () => {
    const { provider } = providerReturning(json({ unexpected: true }));
    await expect(provider.getIntradaySeries(query)).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });

  it('throws UpstreamTimeoutError when the request times out', async () => {
    const { provider } = providerReturning(
      Promise.reject(new DOMException('timed out', 'TimeoutError')),
    );
    await expect(provider.getIntradaySeries(query)).rejects.toBeInstanceOf(UpstreamTimeoutError);
  });

  it('throws UpstreamUnavailableError on network failure', async () => {
    const { provider } = providerReturning(Promise.reject(new TypeError('fetch failed')));
    await expect(provider.getIntradaySeries(query)).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });
});
