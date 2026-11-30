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

function appWith(getIntradaySeries: MarketDataProvider['getIntradaySeries']) {
  return createApp({
    config: { CORS_ORIGINS: ['http://localhost:4200'], RATE_LIMIT_PER_MINUTE: 1000 },
    logger: pino({ level: 'silent' }),
    intradaySummaryService: new IntradaySummaryService({ getIntradaySeries }),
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
