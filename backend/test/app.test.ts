import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  SymbolNotFoundError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from '../src/domain/errors.js';
import type { MarketDataProvider } from '../src/providers/market-data-provider.js';
import { IntradaySummaryService } from '../src/services/intraday-summary.service.js';
import { SymbolSearchService } from '../src/services/symbol-search.service.js';

function appWith(getIntradaySeries: MarketDataProvider['getIntradaySeries']) {
  return createApp({
    config: { CORS_ORIGINS: ['http://localhost:4200'], RATE_LIMIT_PER_MINUTE: 1000, SEARCH_RATE_LIMIT_PER_MINUTE: 1000, TRUST_PROXY: 0 },
    logger: pino({ level: 'silent' }),
    intradaySummaryService: new IntradaySummaryService({ getIntradaySeries }),
    symbolSearchService: new SymbolSearchService({ searchSymbols: async () => never() }),
  });
}

describe('GET /api/stocks/:symbol/intraday', () => {
  it('returns daily summaries in the documented format', async () => {
    let requestedSymbol = '';
    const app = appWith(async ({ symbol }) => {
      requestedSymbol = symbol;
      return {
        symbol,
        exchangeTimezone: 'America/New_York',
        bars: [
          { timestamp: Date.parse('2026-11-02T14:30:00Z'), low: 40.1, high: 49.7, volume: 100 },
          { timestamp: Date.parse('2026-11-02T14:45:00Z'), low: 40.4917, high: 49.8068, volume: 50 },
        ],
      };
    });

    const res = await request(app).get('/api/stocks/tsla/intraday');

    expect(res.status).toBe(200);
    expect(requestedSymbol).toBe('TSLA');
    expect(res.body).toEqual([
      { day: '2026-11-02', lowAverage: 40.2959, highAverage: 49.7534, volume: 150 },
    ]);
  });

  it('returns 400 problem details for a malformed symbol', async () => {
    const res = await request(appWith(async () => never())).get('/api/stocks/bad$ymbol/intraday');
    expect(res.status).toBe(400);
    expect(res.type).toBe('application/problem+json');
    expect(res.body).toMatchObject({ status: 400, title: 'Invalid symbol' });
  });

  it.each([
    [new SymbolNotFoundError('NOPE'), 404],
    [new UpstreamUnavailableError('down'), 502],
    [new UpstreamTimeoutError('slow'), 504],
    [new Error('bug'), 500],
  ])('maps %o to HTTP %i', async (error, status) => {
    const res = await request(appWith(async () => Promise.reject(error))).get(
      '/api/stocks/NOPE/intraday',
    );
    expect(res.status).toBe(status);
    expect(res.body.status).toBe(status);
  });

  it('does not leak internal error messages on 500', async () => {
    const res = await request(appWith(async () => Promise.reject(new Error('secret')))).get(
      '/api/stocks/TSLA/intraday',
    );
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});

describe('misc routes', () => {
  it('GET /health returns ok', async () => {
    const res = await request(appWith(async () => never())).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('unknown routes return 404 problem details', async () => {
    const res = await request(appWith(async () => never())).get('/nope');
    expect(res.status).toBe(404);
    expect(res.type).toBe('application/problem+json');
  });
});

function never(): never {
  throw new Error('provider should not be called');
}

describe('rate limiting behind a proxy', () => {
  function limitedApp(trustProxy: number) {
    return createApp({
      config: { CORS_ORIGINS: [], RATE_LIMIT_PER_MINUTE: 1, SEARCH_RATE_LIMIT_PER_MINUTE: 5, TRUST_PROXY: trustProxy },
      logger: pino({ level: 'silent' }),
      intradaySummaryService: new IntradaySummaryService({
        getIntradaySeries: async ({ symbol }) => ({ symbol, exchangeTimezone: 'UTC', bars: [] }),
      }),
      symbolSearchService: new SymbolSearchService({ searchSymbols: async () => [] }),
    });
  }

  it('limits each forwarded client separately when TRUST_PROXY=1', async () => {
    const app = limitedApp(1);
    const get = (ip: string) =>
      request(app).get('/api/stocks/TSLA/intraday').set('X-Forwarded-For', ip);

    expect((await get('203.0.113.1')).status).toBe(200);
    expect((await get('203.0.113.2')).status).toBe(200); // different client, own budget
    expect((await get('203.0.113.1')).status).toBe(429);
  });

  it('ignores X-Forwarded-For when TRUST_PROXY=0 (cannot be spoofed)', async () => {
    const app = limitedApp(0);
    const get = (ip: string) =>
      request(app).get('/api/stocks/TSLA/intraday').set('X-Forwarded-For', ip);

    expect((await get('203.0.113.1')).status).toBe(200);
    expect((await get('203.0.113.2')).status).toBe(429);
  });
});

describe('separate rate-limit budgets', () => {
  const app = createApp({
    config: {
      CORS_ORIGINS: [],
      RATE_LIMIT_PER_MINUTE: 1,
      SEARCH_RATE_LIMIT_PER_MINUTE: 3,
      TRUST_PROXY: 0,
    },
    logger: pino({ level: 'silent' }),
    intradaySummaryService: new IntradaySummaryService({
      getIntradaySeries: async ({ symbol }) => ({ symbol, exchangeTimezone: 'UTC', bars: [] }),
    }),
    symbolSearchService: new SymbolSearchService({ searchSymbols: async () => [] }),
  });

  it('autocomplete traffic does not consume the intraday quota', async () => {
    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/api/symbols/search').query({ q: 'ts' })).status).toBe(200);
    }
    expect((await request(app).get('/api/symbols/search').query({ q: 'ts' })).status).toBe(429);

    expect((await request(app).get('/api/stocks/TSLA/intraday')).status).toBe(200);
    const limited = await request(app).get('/api/stocks/TSLA/intraday');
    expect(limited.status).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(limited.body).toMatchObject({ status: 429, title: 'Too Many Requests' });
  });
});
