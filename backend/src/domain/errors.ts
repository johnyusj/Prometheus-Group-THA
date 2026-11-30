/**
 * Domain errors. They describe *what* went wrong; translating them to HTTP
 * status codes is the HTTP layer's job (see http/middleware/error-handler.ts).
 */
export abstract class AppError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class InvalidSymbolError extends AppError {
  constructor(readonly symbol: string) {
    super(`"${symbol}" is not a valid stock symbol.`);
  }
}

export class SymbolNotFoundError extends AppError {
  constructor(readonly symbol: string) {
    super(`No market data found for symbol "${symbol}".`);
  }
}

/** The upstream data provider failed or returned something we could not use. */
export class UpstreamUnavailableError extends AppError {}

/** The upstream data provider did not respond in time. */
export class UpstreamTimeoutError extends AppError {}

export class InvalidSearchQueryError extends AppError {
  constructor(readonly query: string) {
    super('Search query must be 1-50 letters, digits, spaces or . , & \' ^ = -');
  }
}
