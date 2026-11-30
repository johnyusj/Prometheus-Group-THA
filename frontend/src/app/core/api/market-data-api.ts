import { httpResource, type HttpResourceRef } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { DailySummary } from '../models/daily-summary';
import type { SymbolMatch } from '../models/symbol-match';
import { API_BASE_URL } from './api-config';

/**
 * Client-side ceilings so the UI never spins forever (e.g. `ng serve` against a hung
 * backend). Intraday is above the server-side timeouts (backend 8s, nginx 20s) so
 * those produce their more specific errors first.
 */
const INTRADAY_TIMEOUT_MS = 30_000;
const SEARCH_TIMEOUT_MS = 10_000;

/**
 * Single place that knows the backend's URLs. Methods return reactive
 * `httpResource`s: they re-fetch when the source signal changes, cancel stale
 * in-flight requests, and expose loading/error/value state as signals.
 * They do not fetch while the source returns `undefined`.
 *
 * Must be called in an injection context (e.g. a component field initializer).
 */
@Injectable({ providedIn: 'root' })
export class MarketDataApi {
  private readonly baseUrl = inject(API_BASE_URL);

  dailySummaries(symbol: () => string | undefined): HttpResourceRef<DailySummary[]> {
    return httpResource<DailySummary[]>(
      () => {
        const s = symbol();
        return s
          ? {
              url: `${this.baseUrl}/stocks/${encodeURIComponent(s)}/intraday`,
              timeout: INTRADAY_TIMEOUT_MS,
            }
          : undefined;
      },
      { defaultValue: [] },
    );
  }

  searchSymbols(query: () => string | undefined): HttpResourceRef<SymbolMatch[]> {
    return httpResource<SymbolMatch[]>(
      () => {
        const q = query();
        return q
          ? { url: `${this.baseUrl}/symbols/search`, params: { q }, timeout: SEARCH_TIMEOUT_MS }
          : undefined;
      },
      { defaultValue: [] },
    );
  }
}
