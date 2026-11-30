import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { DailySummary } from '../../core/models/daily-summary';
import { IntradayPage } from './intraday-page';

const DAYS: DailySummary[] = [
  { day: '2026-11-02', lowAverage: 406.201, highAverage: 408.9048, volume: 39849689 },
  { day: '2026-11-03', lowAverage: 398.4825, highAverage: 400.1821, volume: 32274494 },
];

describe('IntradayPage', () => {
  let fixture: ComponentFixture<IntradayPage>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [IntradayPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(IntradayPage);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const errorPanel = () => el().querySelector('app-error-panel [role="alert"]');
  const panelInControls = () => el().querySelector('.controls app-error-panel');
  const panelAtBottom = () => el().querySelector('app-error-panel.error-bottom');
  const searchInput = () => el().querySelector('input[role="combobox"]') as HTMLInputElement;
  const retryButton = () => errorPanel()?.querySelector('button') ?? null;

  /**
   * Sets the route inputs and runs change detection so the request is issued.
   * (Not whenStable(): it would wait for the pending HTTP request we have yet to flush.)
   */
  function load(symbol: string, view?: string) {
    fixture.componentRef.setInput('symbol', symbol);
    if (view) fixture.componentRef.setInput('view', view);
    TestBed.tick();
  }

  async function respond(url: string, body: object | null, status = 200, headers = {}) {
    http.expectOne(url).flush(body, { status, statusText: String(status), headers });
    await fixture.whenStable();
  }

  it('shows a hint and makes no request when no symbol is selected', async () => {
    await fixture.whenStable();
    expect(text()).toContain('Search for a ticker');
  });

  it('fetches the normalized symbol and renders the table view', async () => {
    load('tsla', 'table');
    await respond('/api/stocks/TSLA/intraday', DAYS);

    const rows = el().querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('406.2010');
    expect(rows[0]?.textContent).toContain('408.9048');
    expect(rows[0]?.textContent).toContain('39,849,689');
    expect(text()).toContain('2 of 2 trading days');
    expect(errorPanel()).toBeNull();
  });

  it('clears previous results and shows the error panel when a request fails', async () => {
    load('TSLA', 'table');
    await respond('/api/stocks/TSLA/intraday', DAYS);
    expect(el().querySelector('table')).not.toBeNull();

    load('NOPE');
    await respond(
      '/api/stocks/NOPE/intraday',
      { title: 'Symbol not found', status: 404, detail: 'No market data found for symbol "NOPE".' },
      404,
    );

    expect(el().querySelector('table')).toBeNull();
    expect(el().querySelector('app-daily-chart')).toBeNull();
    expect(errorPanel()?.textContent).toContain('No market data found for symbol "NOPE".');
    expect(el().querySelectorAll('app-date-range input:disabled')).toHaveLength(2);
  });

  it('does not offer "Try again" for an unknown symbol', async () => {
    load('NOPE');
    await respond('/api/stocks/NOPE/intraday', { detail: 'not found' }, 404);
    expect(errorPanel()?.textContent).toContain('BRK-B'); // actionable hint instead
    expect(retryButton()).toBeNull();
  });

  it('shows ticker errors right under the search controls', async () => {
    load('NOPE');
    await respond('/api/stocks/NOPE/intraday', { detail: 'not found' }, 404);
    expect(panelInControls()).not.toBeNull();
    expect(panelAtBottom()).toBeNull();
    expect(searchInput().getAttribute('aria-invalid')).toBe('true');
    expect(text()).not.toContain('Search for a ticker'); // no intro text under the error
  });

  it('shows service errors at the bottom without marking the input invalid', async () => {
    load('TSLA');
    await respond('/api/stocks/TSLA/intraday', { detail: 'down' }, 502);
    expect(panelAtBottom()).not.toBeNull();
    expect(panelInControls()).toBeNull();
    expect(searchInput().getAttribute('aria-invalid')).toBeNull();
  });

  it('offers "Try again" for upstream failures and retries', async () => {
    load('TSLA');
    await respond('/api/stocks/TSLA/intraday', { detail: 'down' }, 502);
    expect(errorPanel()?.textContent).toContain('Market data unavailable');

    retryButton()!.click();
    TestBed.tick();
    await respond('/api/stocks/TSLA/intraday', DAYS);
    expect(errorPanel()).toBeNull();
  });

  it('shows a Retry-After countdown for 429 and keeps retry disabled until it elapses', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      load('TSLA');
      http
        .expectOne('/api/stocks/TSLA/intraday')
        .flush(
          { status: 429 },
          { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '3' } },
        );
      await fixture.whenStable();

      expect(retryButton()?.disabled).toBe(true);
      expect(retryButton()?.textContent).toContain('Try again in 3s');

      vi.advanceTimersByTime(3000);
      await fixture.whenStable();
      expect(retryButton()?.disabled).toBe(false);
      expect(retryButton()?.textContent?.trim()).toBe('Try again');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the error panel for an invalid symbol typed in the search box', async () => {
    load('TSLA', 'table');
    await respond('/api/stocks/TSLA/intraday', DAYS);

    const input = el().querySelector('input[role="combobox"]') as HTMLInputElement;
    input.value = 'not a symbol';
    input.dispatchEvent(new Event('input'));
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(errorPanel()?.textContent).toContain('Enter a valid ticker symbol');
    expect(panelInControls()).not.toBeNull();
    expect(el().querySelector('table')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('search-error');
    expect(retryButton()).toBeNull();
  });

  it('shows an empty state when the symbol has no trades', async () => {
    load('QUIET');
    await respond('/api/stocks/QUIET/intraday', []);
    expect(text()).toContain('No intraday trading data for QUIET');
  });

  it('ignores an invalid symbol from the URL', async () => {
    load('<bad>');
    await fixture.whenStable();
    expect(text()).toContain('Search for a ticker');
  });

  it('puts the view in the URL when toggled', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    load('TSLA', 'table');
    await respond('/api/stocks/TSLA/intraday', DAYS);

    const graphButton = [...el().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Graph',
    );
    graphButton?.click();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { view: null }, queryParamsHandling: 'merge' }),
    );
  });
});
