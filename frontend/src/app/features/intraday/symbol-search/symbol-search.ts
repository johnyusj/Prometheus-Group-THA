import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';
import { MarketDataApi } from '../../../core/api/market-data-api';
import type { SymbolMatch } from '../../../core/models/symbol-match';
import { isValidSearchQuery, normalizeSymbol } from '../../../core/models/symbol';

/** Delay between the last keystroke and the suggestion request. */
export const SUGGESTION_DEBOUNCE_MS = 250;

let nextId = 0;

/**
 * Ticker search box with autocomplete, following the WAI-ARIA combobox pattern
 * (keyboard: ↑/↓ to move, Enter to choose/submit, Esc to close).
 */
@Component({
  selector: 'app-symbol-search',
  templateUrl: './symbol-search.html',
  styleUrl: './symbol-search.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SymbolSearch {
  /** Symbol currently displayed (e.g. from the URL). */
  readonly value = input('');
  /** Marks the input invalid (the page shows the message in its error panel). */
  readonly invalid = input(false);
  /** Id of the element describing the current error, for aria-describedby. */
  readonly errorId = input<string | null>(null);
  /** Emits a validated, upper-cased symbol when the user searches. */
  readonly searched = output<string>();
  /** Emits a user-facing message when the typed text is not a valid symbol. */
  readonly rejected = output<string>();

  protected readonly listboxId = `symbol-search-listbox-${nextId++}`;
  protected readonly text = linkedSignal(() => this.value());
  protected readonly open = signal(false);
  protected readonly activeIndex = signal(-1);

  private readonly debouncedText = toSignal(
    toObservable(this.text).pipe(
      map((t) => t.trim()),
      debounceTime(SUGGESTION_DEBOUNCE_MS),
      distinctUntilChanged(),
    ),
    { initialValue: '' },
  );

  // Suggestions only load while the list is open and the text is a query the backend
  // accepts; failures just hide the list (autocomplete is a convenience - the user
  // can still submit a symbol).
  private readonly suggestions = inject(MarketDataApi).searchSymbols(() => {
    const query = this.debouncedText();
    return this.open() && isValidSearchQuery(query) ? query : undefined;
  });

  protected readonly options = computed<readonly SymbolMatch[]>(() =>
    this.open() && this.suggestions.hasValue() ? this.suggestions.value() : [],
  );
  protected readonly expanded = computed(() => this.options().length > 0);

  protected optionId(index: number): string {
    return `${this.listboxId}-option-${index}`;
  }

  protected onInput(value: string): void {
    this.text.set(value);
    this.open.set(true);
    this.activeIndex.set(-1);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.open.set(true);
        if (count) this.activeIndex.update((i) => (i + 1) % count);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (count) this.activeIndex.update((i) => (i <= 0 ? count - 1 : i - 1));
        break;
      case 'Enter': {
        const active = this.options()[this.activeIndex()];
        if (this.expanded() && active) {
          event.preventDefault();
          this.choose(active);
        }
        // Otherwise let the form submit with the typed text.
        break;
      }
      case 'Escape':
        this.close();
        break;
    }
  }

  protected choose(match: SymbolMatch): void {
    this.text.set(match.symbol);
    this.submit();
  }

  protected submit(): void {
    const symbol = normalizeSymbol(this.text());
    this.close();
    if (!symbol) {
      this.rejected.emit('Enter a valid ticker symbol, e.g. TSLA or BTC-USD.');
      return;
    }
    this.text.set(symbol);
    this.searched.emit(symbol);
  }

  protected close(): void {
    this.open.set(false);
    this.activeIndex.set(-1);
  }
}
