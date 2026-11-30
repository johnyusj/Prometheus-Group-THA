import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { SUGGESTION_DEBOUNCE_MS, SymbolSearch } from './symbol-search';

describe('SymbolSearch', () => {
  let fixture: ComponentFixture<SymbolSearch>;
  let http: HttpTestingController;
  let searched: string[];
  let rejected: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [SymbolSearch],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(SymbolSearch);
    http = TestBed.inject(HttpTestingController);
    searched = [];
    rejected = [];
    fixture.componentInstance.searched.subscribe((s) => searched.push(s));
    fixture.componentInstance.rejected.subscribe((m) => rejected.push(m));
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const input = () => el().querySelector('input') as HTMLInputElement;

  function type(value: string) {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function key(k: string) {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true }));
    fixture.detectChanges();
  }

  /** Lets fake-timed work (debounce, zoneless scheduling, response delivery) run. */
  async function settle(ms = 0) {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }

  async function flushSuggestions(q: string) {
    await settle(SUGGESTION_DEBOUNCE_MS);
    http
      .expectOne((r) => r.url === '/api/symbols/search' && r.params.get('q') === q)
      .flush([
        { symbol: 'TSLA', name: 'Tesla, Inc.', exchange: 'NASDAQ', type: 'Equity' },
        { symbol: 'TSM', name: 'Taiwan Semiconductor', exchange: 'NYSE', type: 'Equity' },
      ]);
    await settle();
  }

  it('debounces typing into a single suggestion request', async () => {
    type('T');
    await settle(100);
    type('TS');
    await flushSuggestions('TS'); // no request was made for "T"

    const options = el().querySelectorAll('[role="option"]');
    expect(options).toHaveLength(2);
    expect(input().getAttribute('aria-expanded')).toBe('true');
  });

  it('selects a suggestion with the keyboard', async () => {
    type('ts');
    await flushSuggestions('ts');

    key('ArrowDown');
    key('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toContain('option-1');

    key('Enter');
    expect(searched).toEqual(['TSM']);
    expect(input().value).toBe('TSM');
    expect(input().getAttribute('aria-expanded')).toBe('false');
  });

  it('selects a suggestion with the mouse', async () => {
    type('ts');
    await flushSuggestions('ts');
    (el().querySelector('[role="option"]') as HTMLElement).click();
    expect(searched).toEqual(['TSLA']);
  });

  it('submits the typed text, normalized', () => {
    type(' tsla ');
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(searched).toEqual(['TSLA']);
  });

  it('rejects an invalid symbol instead of submitting it', () => {
    type('not a symbol');
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(searched).toEqual([]);
    expect(rejected).toEqual(['Enter a valid ticker symbol, e.g. TSLA or BTC-USD.']);
  });

  it('marks the input invalid when the page reports an error', () => {
    fixture.componentRef.setInput('invalid', true);
    fixture.componentRef.setInput('errorId', 'search-error');
    fixture.detectChanges();
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(input().getAttribute('aria-describedby')).toBe('search-error');
  });

  it('never requests suggestions for a query the backend would reject', async () => {
    type('$TS');
    await settle(SUGGESTION_DEBOUNCE_MS);
    http.expectNone((r) => r.url === '/api/symbols/search');
  });

  it('closes suggestions on Escape', async () => {
    type('ts');
    await flushSuggestions('ts');
    key('Escape');
    expect(el().querySelectorAll('[role="option"]')).toHaveLength(0);
  });
});
