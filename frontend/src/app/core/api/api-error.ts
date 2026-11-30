import { HttpErrorResponse } from '@angular/common/http';

/** What the UI needs to present a failure. */
export interface ErrorView {
  /**
   * `input`: the ticker itself is the problem (malformed or unknown) - shown next to
   * the search controls. `request`: the request failed for other reasons.
   */
  readonly category: 'input' | 'request';
  readonly title: string;
  readonly message: string;
  /** Actionable advice, e.g. how to fix the input. */
  readonly hint?: string;
  /** Whether repeating the same request could succeed (false for bad input / unknown symbol). */
  readonly retryable: boolean;
  /** Seconds to wait before retrying, from the server's Retry-After header. */
  readonly retryAfterSeconds?: number;
}

/** RFC 9457 problem details, the backend's error body format. */
interface ProblemDetails {
  readonly detail?: string;
}

const SYMBOL_HINT =
  'Check the ticker. Share classes use a dash (BRK-B, not BRK.B) and non-US listings ' +
  'need an exchange suffix (e.g. 7203.T for Tokyo).';

/** Turns any API failure into a view that is safe and useful to show users. */
export function toErrorView(error: unknown): ErrorView {
  if (!(error instanceof HttpErrorResponse)) {
    return {
      category: 'request',
      title: 'Something went wrong',
      message: 'Please try again.',
      retryable: true,
    };
  }
  // Only trust our backend's JSON problem bodies; proxies (nginx) may return HTML.
  const body: unknown = error.error;
  const detail = body && typeof body === 'object' ? (body as ProblemDetails).detail : undefined;

  switch (error.status) {
    case 0:
      return isTimeout(error)
        ? {
            category: 'request',
            title: 'Request timed out',
            message: 'The server took too long to respond.',
            retryable: true,
          }
        : {
            category: 'request',
            title: 'Unable to reach the server',
            message: 'Check your connection and try again.',
            retryable: true,
          };
    case 400:
      return {
        category: 'input',
        title: 'Invalid symbol',
        message: detail ?? 'That does not look like a valid stock symbol.',
        hint: SYMBOL_HINT,
        retryable: false,
      };
    case 404:
      return {
        category: 'input',
        title: 'Symbol not found',
        message: detail ?? 'No market data was found for that symbol.',
        hint: SYMBOL_HINT,
        retryable: false,
      };
    case 429: {
      const retryAfterSeconds = parseRetryAfter(error.headers.get('Retry-After'));
      return {
        category: 'request',
        title: 'Too many requests',
        message: 'You have made a lot of requests in a short time.',
        retryable: true,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      };
    }
    case 502:
    case 503:
      return {
        category: 'request',
        title: 'Market data unavailable',
        message: 'The market data provider is currently unavailable. Please try again shortly.',
        retryable: true,
      };
    case 504:
      return {
        category: 'request',
        title: 'Request timed out',
        message: 'The market data provider took too long to respond.',
        retryable: true,
      };
    default:
      // Never surface server-side details for 500s.
      return {
        category: 'request',
        title: 'Something went wrong',
        message: 'Please try again.',
        retryable: true,
      };
  }
}

/** Error view for input rejected before any request is made. */
export function invalidSymbolError(message: string): ErrorView {
  return {
    category: 'input',
    title: 'Invalid symbol',
    message,
    hint: SYMBOL_HINT,
    retryable: false,
  };
}

function isTimeout(error: HttpErrorResponse): boolean {
  const cause: unknown = error.error;
  return cause instanceof Error || cause instanceof DOMException
    ? cause.name === 'TimeoutError'
    : false;
}

/** Retry-After is either delta-seconds or an HTTP date (RFC 9110 §10.2.3). */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return seconds > 0 ? Math.ceil(seconds) : undefined;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  const delta = Math.ceil((date - now) / 1000);
  return delta > 0 ? delta : undefined;
}
