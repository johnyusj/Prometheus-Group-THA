import { describe, expect, it, vi } from 'vitest';
import { UpstreamUnavailableError } from '../src/domain/errors.js';
import { YahooHttpClient } from '../src/providers/yahoo/yahoo-http-client.js';
import { YahooSymbolSearchProvider } from '../src/providers/yahoo/yahoo-symbol-search.provider.js';

function providerReturning(response: Response) {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response);
  const http = new YahooHttpClient({
    baseUrl: 'https://example.test',
    timeoutMs: 1000,
    userAgent: 'test-agent',
    fetchFn,
  });
  return { provider: new YahooSymbolSearchProvider(http), fetchFn };
}

describe('YahooSymbolSearchProvider', () => {
  it('queries the search endpoint and maps quotes to SymbolMatch', async () => {
    const { provider, fetchFn } = providerReturning(
      Response.json({
        quotes: [
          {
            symbol: 'TSLA',
            shortname: 'Tesla, Inc.',
            longname: 'Tesla, Inc.',
            exchDisp: 'NASDAQ',
            typeDisp: 'Equity',
            isYahooFinance: true,
          },
          { symbol: 'TSM', shortname: 'Taiwan Semi', exchDisp: 'NYSE', typeDisp: 'Equity' },
          { shortname: 'no symbol – not tradable' },
          { symbol: 'XNEWS', isYahooFinance: false },
        ],
      }),
    );

    const matches = await provider.searchSymbols('ts', 8);

    const url = new URL(String(fetchFn.mock.calls[0]![0]));
    expect(url.pathname).toBe('/v1/finance/search');
    expect(url.searchParams.get('q')).toBe('ts');
    expect(url.searchParams.get('quotesCount')).toBe('8');
    expect(matches).toEqual([
      { symbol: 'TSLA', name: 'Tesla, Inc.', exchange: 'NASDAQ', type: 'Equity' },
      { symbol: 'TSM', name: 'Taiwan Semi', exchange: 'NYSE', type: 'Equity' },
    ]);
  });

  it('respects the limit', async () => {
    const quotes = Array.from({ length: 10 }, (_, i) => ({ symbol: `S${i}` }));
    const { provider } = providerReturning(Response.json({ quotes }));
    expect(await provider.searchSymbols('s', 3)).toHaveLength(3);
  });

  it('throws UpstreamUnavailableError on non-OK responses or bad payloads', async () => {
    await expect(
      providerReturning(new Response('nope', { status: 500 })).provider.searchSymbols('a', 8),
    ).rejects.toBeInstanceOf(UpstreamUnavailableError);
    await expect(
      providerReturning(Response.json({ wrong: true })).provider.searchSymbols('a', 8),
    ).rejects.toBeInstanceOf(UpstreamUnavailableError);
  });
});
