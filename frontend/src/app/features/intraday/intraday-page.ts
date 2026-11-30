import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { Router } from '@angular/router';
import { type ErrorView, invalidSymbolError, toErrorView } from '../../core/api/api-error';
import { MarketDataApi } from '../../core/api/market-data-api';
import type { DailySummary } from '../../core/models/daily-summary';
import { normalizeSymbol } from '../../core/models/symbol';
import { DailyChart } from './daily-chart/daily-chart';
import { DailyTable } from './daily-table/daily-table';
import { DateRange } from './date-range/date-range';
import { filterByDateRange } from './date-range.util';
import { ErrorPanel } from './error-panel/error-panel';
import { SymbolSearch } from './symbol-search/symbol-search';

export type ResultView = 'chart' | 'table';

/**
 * Search a symbol and view the last month of daily summaries as a chart or table.
 *
 * The symbol and view live in the URL (?symbol=TSLA&view=table), so results are
 * linkable and browser back/forward work. They arrive as inputs via the router's
 * component input binding.
 *
 * Any error clears the results. Ticker errors (malformed or unknown symbol) are shown
 * right under the search controls, next to what needs fixing; other failures
 * (rate limit, provider down, timeouts) are shown at the bottom of the page.
 */
@Component({
  selector: 'app-intraday-page',
  imports: [SymbolSearch, DateRange, DailyChart, DailyTable, ErrorPanel],
  templateUrl: './intraday-page.html',
  styleUrl: './intraday-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntradayPage {
  /** `?symbol=` query param. */
  readonly symbol = input<string | undefined, string | undefined>(undefined, {
    transform: (raw) => (raw ? (normalizeSymbol(raw) ?? undefined) : undefined),
  });
  /** `?view=` query param. */
  readonly view = input<ResultView, string | undefined>('chart', {
    transform: (raw) => (raw === 'table' ? 'table' : 'chart'),
  });

  protected readonly errorId = 'search-error';

  private readonly router = inject(Router);

  protected readonly summaries = inject(MarketDataApi).dailySummaries(() => this.symbol());

  /** Message for input rejected client-side; cleared when the URL's symbol changes. */
  private readonly rejectedInput = linkedSignal<string | undefined, string | null>({
    source: this.symbol,
    computation: () => null,
  });

  protected readonly error = computed<ErrorView | null>(() => {
    const rejected = this.rejectedInput();
    if (rejected) return invalidSymbolError(rejected);
    if (this.summaries.isLoading()) return null;
    const requestError = this.summaries.error();
    return requestError ? toErrorView(requestError) : null;
  });

  protected readonly inputError = computed(() =>
    this.error()?.category === 'input' ? this.error() : null,
  );
  protected readonly requestError = computed(() =>
    this.error()?.category === 'request' ? this.error() : null,
  );

  /** Data to display; empty whenever there is an error, so stale results never linger. */
  protected readonly days = computed<readonly DailySummary[]>(() =>
    !this.error() && this.summaries.hasValue() ? this.summaries.value() : [],
  );
  protected readonly firstDay = computed(() => this.days()[0]?.day ?? '');
  protected readonly lastDay = computed(() => this.days().at(-1)?.day ?? '');

  // Reset the selected range to the full month whenever new data arrives.
  protected readonly from = linkedSignal(() => this.firstDay());
  protected readonly to = linkedSignal(() => this.lastDay());

  protected readonly visibleDays = computed(() =>
    filterByDateRange(this.days(), this.from(), this.to()),
  );

  protected search(symbol: string): void {
    this.rejectedInput.set(null);
    if (symbol === this.symbol()) {
      this.summaries.reload(); // same symbol: refresh instead of a no-op navigation
      return;
    }
    void this.router.navigate([], { queryParams: { symbol }, queryParamsHandling: 'merge' });
  }

  protected rejectInput(message: string): void {
    this.rejectedInput.set(message);
  }

  protected retry(): void {
    this.summaries.reload();
  }

  protected setView(view: ResultView): void {
    void this.router.navigate([], {
      queryParams: { view: view === 'chart' ? null : view },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected resetRange(): void {
    this.from.set(this.firstDay());
    this.to.set(this.lastDay());
  }
}
