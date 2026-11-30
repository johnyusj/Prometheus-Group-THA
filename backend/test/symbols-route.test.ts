import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { UpstreamTimeoutError } from '../src/domain/errors.js';
import type { SymbolSearchProvider } from '../src/providers/symbol-search-provider.js';
import { IntradaySummaryService } from '../src/services/intraday-summary.service.js';
import { MAX_SEARCH_RESULTS, SymbolSearchService } from '../src/services/symbol-search.service.js';

function appWith(searchSymbols: SymbolSearchProvider['searchSymbols']) {
  return createApp({
    config: { CORS_ORIGINS: ['http://localhost:4200'], RATE_LIMIT_PER_MINUTE: 1000, SEARCH_RATE_LIMIT_PER_MINUTE: 1000, TRUST_PROXY: 0 },
    logger: pino({ level: 'silent' }),
    intradaySummaryService: new IntradaySummaryService({
      getIntradaySeries: async () => {
        throw new Error('not used');
      },
    }),
    symbolSearchService: new SymbolSearchService({ searchSymbols }),
  });
}

describe('GET /api/symbols/search', () => {
  it('returns matches for a trimmed query', async () => {
    const search = vi.fn<SymbolSearchProvider['searchSymbols']>().mockResolvedValue([
      { symbol: 'TSLA', name: 'Tesla, Inc.', exchange: 'NASDAQ', type: 'Equity' },
    ]);
    const res = await request(appWith(search)).get('/api/symbols/search').query({ q: '  tesla ' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { symbol: 'TSLA', name: 'Tesla, Inc.', exchange: 'NASDAQ', type: 'Equity' },
    ]);
    expect(search).toHaveBeenCalledWith('tesla', MAX_SEARCH_RESULTS);
  });

  it.each([[''], ['<script>'], ['x'.repeat(51)]])('rejects invalid query %j with 400', async (q) => {
    const search = vi.fn<SymbolSearchProvider['searchSymbols']>();
    const res = await request(appWith(search)).get('/api/symbols/search').query({ q });
    expect(res.status).toBe(400);
    expect(res.body.title).toBe('Invalid search query');
    expect(search).not.toHaveBeenCalled();
  });

  it('returns 400 when q is missing', async () => {
    const res = await request(appWith(vi.fn())).get('/api/symbols/search');
    expect(res.status).toBe(400);
  });

  it('maps upstream timeouts to 504', async () => {
    const res = await request(appWith(async () => Promise.reject(new UpstreamTimeoutError('slow'))))
      .get('/api/symbols/search')
      .query({ q: 'ts' });
    expect(res.status).toBe(504);
  });
});
