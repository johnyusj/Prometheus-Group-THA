# Frontend: Intraday Market Data UI

An Angular 22 single-page app. You search for a ticker (with autocomplete), then view its last month of daily summaries as a **graph** or a **table**, optionally narrowed to a date range.

## Run

The UI needs the backend running on port 3000. See the [root README](../README.md).

```bash
npm install
npm start           # http://localhost:4200; /api is proxied to http://localhost:3000 (proxy.conf.json)
npm test            # unit + component tests (Vitest)
npm run build       # production build → dist/intraday-market-data/browser
npm run k8s:start   # build both images and deploy the full stack to kind → http://localhost:8080
npm run docker:start  # full stack with Docker Compose → http://localhost:8081
```

## Container image

The [`Dockerfile`](Dockerfile) builds the app with Node, then serves it from `nginx-unprivileged`, which runs as non-root on port 8080. The nginx config is [`nginx/default.conf.template`](nginx/default.conf.template):

- It forwards `/api/*` to `$BACKEND_URL`, filled in at container start. In Kubernetes that's `http://backend`; in Compose it's `http://backend:3000`.
- It serves `index.html` for any page route, sets cache headers, and adds a strict CSP and other security headers.

Critical-CSS inlining is turned off in the production build. It inserts an inline `<script>`, which the CSP (`script-src 'self'`) would block.


## Structure

```
src/app/
├── core/
│   ├── api/                 MarketDataApi (httpResource-based), API_BASE_URL token, error → message mapping
│   └── models/              API contract types and symbol validation
└── features/intraday/
    ├── intraday-page.*      Route container: state from URL (?symbol=&view=), loading/error/empty states
    ├── symbol-search/       Accessible combobox with debounced autocomplete
    ├── date-range/          From/to pickers bounded to the days that have data
    ├── daily-chart/         Chart.js: low/high average lines and a separate, aligned volume chart
    └── daily-table/         Tabular view (also serves as the accessible alternative to the chart)
```

## Design notes

- **The URL holds the state.** `?symbol=TSLA&view=table` can be bookmarked and shared, and the browser's back and forward buttons work. Route query parameters are bound directly to the page component's inputs.
- **Data fetching uses signals and `httpResource`.** Changing the symbol cancels the stale request, and loading and error states are signals that the template renders declaratively.
- **Errors:** the backend returns RFC 9457 problem details. `describeApiError` turns them, and network failures, into user-friendly messages. Responses with status 500 never show the server's error text.
- **The date range is filtered on the client**, within the month the API returns. The API contract stays exactly as the spec defines it.
- **Charts:**
  - Price and volume are drawn as two vertically aligned charts rather than one chart with two y-axes.
  - The series colors were checked to be distinguishable for color-blind users, in both light and dark mode.
  - The colors come from CSS custom properties.
- **Accessibility:**
  - The search box follows the WAI-ARIA combobox pattern: ↑/↓ moves through suggestions, Enter selects, Esc closes.
  - Results are announced through `aria-live`.
  - The table has a caption, and its row and column headers are marked up as headers.
  - The chart canvas has a text summary for screen readers.
