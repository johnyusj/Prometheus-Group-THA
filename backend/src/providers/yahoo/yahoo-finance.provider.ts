import { SymbolNotFoundError, UpstreamUnavailableError } from '../../domain/errors.js';
import type { IntradayBar, IntradaySeries } from '../../domain/market-data.js';
import type { IntradayQuery, MarketDataProvider } from '../market-data-provider.js';
import { type YahooChartResult, yahooChartResponseSchema } from './yahoo-chart.schema.js';
import type { YahooHttpClient } from './yahoo-http-client.js';

/** MarketDataProvider backed by Yahoo's /v8/finance/chart endpoint. */
export class YahooFinanceProvider implements MarketDataProvider {
  constructor(private readonly http: YahooHttpClient) {}

  async getIntradaySeries({ symbol, interval, range }: IntradayQuery): Promise<IntradaySeries> {
    const response = await this.http.getJson(`/v8/finance/chart/${encodeURIComponent(symbol)}`, {
      interval,
      range,
      includePrePost: 'false',
    });
    const parsed = yahooChartResponseSchema.safeParse(response.body);

    // Yahoo answers unknown symbols with HTTP 404 and a "Not Found" error body.
    if (response.status === 404 || (parsed.success && parsed.data.chart.error?.code === 'Not Found')) {
      throw new SymbolNotFoundError(symbol);
    }
    if (!response.ok) {
      throw new UpstreamUnavailableError(`Yahoo Finance responded with HTTP ${response.status}.`);
    }
    if (!parsed.success) {
      throw new UpstreamUnavailableError('Yahoo Finance returned an unexpected response shape.', {
        cause: parsed.error,
      });
    }

    const result = parsed.data.chart.result?.[0];
    if (!result) {
      throw new SymbolNotFoundError(symbol);
    }
    return toIntradaySeries(result);
  }
}

/** Zips Yahoo's column-oriented arrays into bars, dropping bars with missing prices. */
function toIntradaySeries(result: YahooChartResult): IntradaySeries {
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators.quote[0];
  const bars: IntradayBar[] = [];

  timestamps.forEach((epochSeconds, i) => {
    const low = quote?.low?.[i];
    const high = quote?.high?.[i];
    if (low == null || high == null) {
      return;
    }
    bars.push({
      timestamp: epochSeconds * 1000,
      low,
      high,
      volume: quote?.volume?.[i] ?? 0,
    });
  });

  return {
    symbol: result.meta.symbol,
    exchangeTimezone: result.meta.exchangeTimezoneName,
    bars,
  };
}
