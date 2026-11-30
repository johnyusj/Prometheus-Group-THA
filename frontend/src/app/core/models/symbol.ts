/**
 * Ticker formats accepted by the backend: equities (TSLA), share classes (BRK-B),
 * crypto/FX (BTC-USD, EURUSD=X) and indices (^GSPC). Mirrors backend validation
 * so obviously bad input is rejected without a round-trip.
 */
const SYMBOL_PATTERN = /^[A-Za-z0-9.\-=^]{1,20}$/;

/** Returns the normalized (trimmed, upper-cased) symbol, or null if invalid. */
export function normalizeSymbol(raw: string): string | null {
  const trimmed = raw.trim();
  return SYMBOL_PATTERN.test(trimmed) ? trimmed.toUpperCase() : null;
}

/**
 * Autocomplete query: ticker or company-name fragment. Mirrors the backend's rule
 * so we never send a request that is guaranteed to be rejected.
 */
const SEARCH_QUERY_PATTERN = /^[\p{L}\p{N} .,&'^=\-]{1,50}$/u;

export function isValidSearchQuery(query: string): boolean {
  return SEARCH_QUERY_PATTERN.test(query);
}
