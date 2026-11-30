import { UpstreamUnavailableError } from '../../domain/errors.js';
import type { SymbolMatch } from '../../domain/symbol-search.js';
import type { SymbolSearchProvider } from '../symbol-search-provider.js';
import type { YahooHttpClient } from './yahoo-http-client.js';
import { yahooSearchResponseSchema } from './yahoo-search.schema.js';

/** SymbolSearchProvider backed by Yahoo's /v1/finance/search endpoint. */
export class YahooSymbolSearchProvider implements SymbolSearchProvider {
  constructor(private readonly http: YahooHttpClient) {}

  async searchSymbols(query: string, limit: number): Promise<SymbolMatch[]> {
    const response = await this.http.getJson('/v1/finance/search', {
      q: query,
      quotesCount: String(limit),
      newsCount: '0',
      listsCount: '0',
      enableFuzzyQuery: 'false',
    });
    if (!response.ok) {
      throw new UpstreamUnavailableError(`Yahoo Finance responded with HTTP ${response.status}.`);
    }
    const parsed = yahooSearchResponseSchema.safeParse(response.body);
    if (!parsed.success) {
      throw new UpstreamUnavailableError('Yahoo Finance returned an unexpected response shape.', {
        cause: parsed.error,
      });
    }

    return parsed.data.quotes
      .filter((q) => q.isYahooFinance !== false && q.symbol)
      .slice(0, limit)
      .map((q) => ({
        symbol: q.symbol!,
        name: q.longname ?? q.shortname ?? q.symbol!,
        exchange: q.exchDisp ?? '',
        type: q.typeDisp ?? '',
      }));
  }
}
