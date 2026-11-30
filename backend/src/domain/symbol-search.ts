/** A tradable instrument matching a search query. Part of the public API contract. */
export interface SymbolMatch {
  readonly symbol: string;
  readonly name: string;
  /** Human-readable exchange, e.g. "NASDAQ". */
  readonly exchange: string;
  /** Human-readable instrument type, e.g. "Equity", "ETF", "Index". */
  readonly type: string;
}
