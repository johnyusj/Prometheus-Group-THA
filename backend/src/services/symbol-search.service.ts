import { z } from 'zod';
import { InvalidSearchQueryError } from '../domain/errors.js';
import type { SymbolMatch } from '../domain/symbol-search.js';
import type { SymbolSearchProvider } from '../providers/symbol-search-provider.js';

export const MAX_SEARCH_RESULTS = 8;

/** Ticker or company-name fragment, e.g. "TS" or "tesla". */
const searchQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(/^[\p{L}\p{N} .,&'^=\-]+$/u);

/** Application use case: "suggest symbols matching what the user has typed". */
export class SymbolSearchService {
  constructor(private readonly provider: SymbolSearchProvider) {}

  async search(rawQuery: string): Promise<SymbolMatch[]> {
    const parsed = searchQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new InvalidSearchQueryError(rawQuery);
    }
    return this.provider.searchSymbols(parsed.data, MAX_SEARCH_RESULTS);
  }
}
