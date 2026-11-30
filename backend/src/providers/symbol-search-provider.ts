import type { SymbolMatch } from '../domain/symbol-search.js';

/**
 * Source of symbol suggestions (autocomplete). Kept separate from
 * MarketDataProvider (interface segregation): a vendor may offer one without the other.
 */
export interface SymbolSearchProvider {
  searchSymbols(query: string, limit: number): Promise<SymbolMatch[]>;
}
