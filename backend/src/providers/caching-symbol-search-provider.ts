import type { SymbolMatch } from '../domain/symbol-search.js';
import { memoizeAsync } from '../lib/memoize-async.js';
import type { Cache } from '../lib/ttl-cache.js';
import type { SymbolSearchProvider } from './symbol-search-provider.js';

/** Decorator that caches (and de-duplicates) another SymbolSearchProvider's results. */
export class CachingSymbolSearchProvider implements SymbolSearchProvider {
  readonly searchSymbols: (query: string, limit: number) => Promise<SymbolMatch[]>;

  constructor(inner: SymbolSearchProvider, cache: Cache<Promise<SymbolMatch[]>>) {
    this.searchSymbols = memoizeAsync(
      (query: string, limit: number) => inner.searchSymbols(query, limit),
      (query, limit) => `${query.toLowerCase()}|${limit}`,
      cache,
    );
  }
}
