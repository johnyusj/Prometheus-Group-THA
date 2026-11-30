/** A symbol suggestion, as returned by GET /api/symbols/search. */
export interface SymbolMatch {
  readonly symbol: string;
  readonly name: string;
  readonly exchange: string;
  readonly type: string;
}
