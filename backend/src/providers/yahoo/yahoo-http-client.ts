import { UpstreamTimeoutError, UpstreamUnavailableError } from '../../domain/errors.js';

export interface YahooHttpClientOptions {
  /** Origin of Yahoo's API, e.g. https://query1.finance.yahoo.com */
  readonly baseUrl: string;
  readonly timeoutMs: number;
  /** Yahoo rejects requests without a browser-like User-Agent (HTTP 429). */
  readonly userAgent: string;
  /** Injectable for tests; defaults to the global fetch. */
  readonly fetchFn?: typeof fetch;
}

export interface YahooHttpResponse {
  readonly status: number;
  readonly ok: boolean;
  /** Parsed JSON body, or undefined if the body was not valid JSON. */
  readonly body: unknown;
}

/**
 * Thin HTTP client shared by all Yahoo adapters. Owns the cross-cutting concerns
 * (User-Agent, timeout, network-error mapping) so each adapter only deals with
 * its endpoint's payload.
 */
export class YahooHttpClient {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: YahooHttpClientOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async getJson(path: string, params: Record<string, string>): Promise<YahooHttpResponse> {
    const url = new URL(path, this.options.baseUrl);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        headers: { 'User-Agent': this.options.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new UpstreamTimeoutError(
          `Yahoo Finance did not respond within ${this.options.timeoutMs} ms.`,
          { cause: error },
        );
      }
      throw new UpstreamUnavailableError('Could not reach Yahoo Finance.', { cause: error });
    }

    const body: unknown = await response.json().catch(() => undefined);
    return { status: response.status, ok: response.ok, body };
  }
}
