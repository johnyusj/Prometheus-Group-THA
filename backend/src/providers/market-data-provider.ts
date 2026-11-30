import type { IntradaySeries } from '../domain/market-data.js';

export type IntradayInterval = '1m' | '5m' | '15m' | '30m' | '1h';
export type LookbackRange = '1d' | '5d' | '1mo';

export interface IntradayQuery {
  readonly symbol: string;
  readonly interval: IntradayInterval;
  readonly range: LookbackRange;
}

/**
 * Source of intraday market data. Implementations translate a vendor's API into
 * the domain model, so the rest of the app never depends on a specific vendor.
 *
 * Implementations must throw SymbolNotFoundError, UpstreamTimeoutError or
 * UpstreamUnavailableError (from domain/errors) rather than vendor-specific errors.
 */
export interface MarketDataProvider {
  getIntradaySeries(query: IntradayQuery): Promise<IntradaySeries>;
}
