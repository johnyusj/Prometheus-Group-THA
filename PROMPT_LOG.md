# Prompt Log

A record of how AI (Claude Code, running Claude Opus 5.5) was used to build this project. For each prompt it lists what I asked, why I asked it, and what I kept, changed or rejected.

Manual changes I made outside of AI are listed in their own section at the bottom.

---

## 1. Project orientation and plan

**Prompt**

> *(Attached the take-home assessment PDF)* so this is the project i am working on, I have already added node.js and angular. The backend will be in this repo as well

**Why this prompt**

I had already generated the Angular app myself (`ng new`, which adds SSR by default). Before writing any code, I wanted the AI to read the full brief, look at the repo as it was, and propose an architecture. That way I could agree on the design first instead of getting a lot of code to review all at once.

**What came back**

- A proposed repo layout: `backend/` and `frontend/`, with `README.md` and `PROMPT_LOG.md` at the root.
- A layered backend design: route → service → `MarketDataProvider` interface → Yahoo adapter. The point is that the data vendor can be swapped without touching business logic.
- Requirements the brief doesn't state but that matter for correctness:
  - **Group by trading day in the exchange's timezone**, not UTC.
  - **Skip `null` bars**, which Yahoo returns for intervals with no trades.
  - Map an invalid symbol to a clean 404, and upstream failures to 502/504.
- Three decisions for me: keep or remove Angular SSR, Express or Fastify, and which chart library.

**Kept / changed / rejected**

- **Kept** the layout, the layered design, and the requirements list above.
- **Decisions (I accepted the AI's recommendations):**
  - **Remove Angular SSR** (to be done in the frontend step). The app is a client-side SPA that calls our own API. SSR adds a second Express server and complexity without any benefit here.
  - **Express 5**, because it's widely known and its async error handling is good enough. Fastify was the alternative.
  - **ng2-charts (Chart.js)** for the frontend chart.
- **Changed:** nothing at this stage.

---

## 2. Backend implementation

**Prompt**

> do that, lets get started on the backend, and also update the prompt_log.md

**Why this prompt**

I wanted a complete, tested backend before starting the UI, so the frontend is built against a real, verified API contract.

**What the AI did (and what I checked)**

1. **Checked the real Yahoo API before writing any code.** With `curl` it confirmed:
   - **No `User-Agent` → HTTP 429.** The header is mandatory, so it's built into the adapter and configurable.
   - **Unknown symbol → HTTP 404** with `{"chart":{"error":{"code":"Not Found"}}}`.
   - `range=1mo&interval=15m` returns the last month directly, so there's no need to fetch more and filter.
   - `7203.T` reports `Asia/Tokyo` and `BTC-USD` reports `UTC`. This confirmed that grouping by UTC date would be wrong for non-US symbols.
2. **Moved** `intraday-market-data/` → `frontend/` with `git mv`, so file history is preserved.
3. **Scaffolded `backend/`** (Node + TypeScript, ESM, strict tsconfig):

| Layer | File | Responsibility |
|---|---|---|
| Domain | `domain/market-data.ts`, `errors.ts`, `symbol.ts` | Types, vendor-neutral errors, symbol validation |
| Provider port | `providers/market-data-provider.ts` | `MarketDataProvider` interface |
| Adapter | `providers/yahoo/*` | Yahoo HTTP call and zod validation of the response |
| Decorator | `providers/caching-market-data-provider.ts` | TTL cache and de-duplication of concurrent requests |
| Logic | `services/daily-aggregator.ts` | Pure function: group by day, averages, 4-decimal rounding |
| Use case | `services/intraday-summary.service.ts` | "Last month of 15-minute bars, summarized by day" |
| HTTP | `app.ts`, `http/*` | Express app, routes, RFC 9457 problem+json errors |
| Composition root | `server.ts` | Wires the concrete classes together; graceful shutdown |

4. **Production basics:**
   - Config validated with zod at startup (fails fast on bad values).
   - `helmet` for security headers, CORS restricted to an allow-list, and rate limiting.
   - Structured logs with `pino`.
   - Upstream requests time out, using `AbortSignal.timeout`.
   - 500 responses never include internal error messages.
5. **Tests:** 25 vitest and supertest tests covering:
   - Aggregation: averaging, rounding, timezone bucketing, ordering, and empty input.
   - The Yahoo adapter: request URL and headers, null handling, and each error path.
   - The cache: TTL, de-duplication of concurrent requests, and that failures are not cached.
   - The HTTP layer: the response format and how each error maps to a status code.
6. **Checked end to end against live Yahoo data.** The API's TSLA numbers matched an independent Python calculation from the raw Yahoo response exactly, for example `2026-11-02 → low 406.201, high 408.9048, vol 39849689`. `7203.T` correctly has no row for 2026-11-03, a Japanese public holiday.

**Kept / changed / rejected**

- **Kept:**
  - The layered design.
  - The **caching decorator**. It keeps caching out of both the Yahoo adapter and the service, and it can be turned off with `CACHE_TTL_SECONDS=0`.
  - **Keeping HTTP status codes out of domain errors.** The error handler is the only place they're mapped.
- **Changed (during review):**
  - The first version of the caching decorator removed a failed request's cache entry by key alone. If a newer request had replaced that entry in the meantime, the failure would have deleted the newer, valid entry. **It now only removes the entry if it's still the same promise.**
  - A `sed` edit to `.env.example` duplicated a comment line. It was caught when reviewing the output and fixed.
  - Logging: I didn't want `pino-pretty` (a dev dependency) loaded in production code. **The app always logs JSON**, and only the `dev` npm script pipes the output through `pino-pretty`.
- **Rejected / deferred:**
  - **Pre- and post-market bars** (`includePrePost=false`). The daily averages use regular trading hours only, which is the usual meaning of an intraday daily summary. This can be added later as a query parameter.
  - **A shared cache such as Redis.** The in-memory cache sits behind a `Cache` interface, so it can be replaced once the API runs on more than one instance.
  - **OpenAPI/Swagger docs.** Worth adding as the API grows, but not essential for a single endpoint.

---

## 3. Containerization and local Kubernetes (kind)

**Prompt**

> for building the backend, build kubernetes in dockers so I can run the backend locally through docker and kubernetes

**Why this prompt**

I wanted to run the backend the way it would run in production: as a container image deployed to Kubernetes. That way the image, probes, config and shutdown behavior get tested locally, not just `npm run dev`.

**What the AI did**

- **Checked the tools first.**
  - The Docker daemon wasn't running and `kind` wasn't installed. It started Docker Desktop and ran `brew install kind`.
  - It noticed my kubeconfig already has several other clusters (`bdb-*`). Because of that, **every `kubectl` call in the script passes `--context kind-intraday-market-data` explicitly**, so it can never act on another cluster by accident.
- **`backend/Dockerfile`:**
  - Multi-stage build: compile in one stage, install production dependencies in another, then a small runtime stage.
  - Uses `node:26-alpine` (current Active LTS) and runs as the non-root `node` user.
  - Starts with `node` directly rather than through `npm`, so SIGTERM reaches the app's graceful-shutdown handler.
- **`docker-compose.yml`** for plain Docker, with a read-only filesystem and `no-new-privileges`.
- **`deploy/k8s`** (Kustomize):
  - `base` holds the Namespace, ConfigMap, Deployment and Service.
  - The `overlays/local` overlay uses the locally loaded image and a NodePort.
  - Deployment: 2 replicas, startup, readiness and liveness probes, resource requests and limits, a hardened `securityContext`, and a `preStop` sleep.
- **`deploy/kind/cluster.yaml`** maps the NodePort to `localhost:8080`, so `kubectl port-forward` isn't needed.
- **`scripts/k8s-local.sh`** with `up | deploy | status | logs | down`.

**Verification**

- `docker compose up`:
  - TSLA → 200 and an unknown symbol → 404.
  - The container reports healthy and runs as `uid=1000(node)`.
- `scripts/k8s-local.sh up`: the cluster was created, 2/2 pods became Ready, and the API answered at `localhost:8080`.
- **Zero-downtime check:** 400 back-to-back requests during a `rollout restart` all returned **200**. That confirms the `preStop` delay, the readiness probe and the app's SIGTERM handling work together.

**Kept / changed / rejected**

- **Kept:**
  - Kustomize with base and overlay, instead of Helm. It's simpler for one service, and a `prod` overlay with a registry image and Ingress can be added later.
  - Pinning `--context` in the script.
  - Exposing the API through kind's `extraPortMappings` instead of `port-forward`.
- **Changed:**
  - The first `docker compose` smoke test returned an empty body. curl's `--retry-connrefused` doesn't retry when Docker's port proxy accepts the connection before the app is listening. **The test now polls `/health` first.** This was a test-harness problem, not an app bug.
  - The script's usage message cut off its own header, so it was fixed.
- **Noted (not fixed, documented in the README):**
  - `kind create cluster` switches the kubectl current context. That's kind's default behavior.
  - With 2 replicas, the in-memory cache and rate limiter are per pod. A shared store such as Redis would be needed in production.
- **Rejected:**
  - **Helm:** not needed for a single service.
  - **An Ingress controller:** NodePort is enough for local use.
  - **Distroless:** alpine keeps `wget` available for the Docker `HEALTHCHECK`, and the image runs as non-root either way.

---

## 4. npm scripts for building and running containers and pods

**Prompt**

> update package.json scripts to fit how to start the pod and how to build

**Why this prompt**

I wanted one place, `npm run …` in `backend/`, for every way of building and running the backend. That way nobody has to remember the separate `docker`, `docker compose` and script commands.

**What the AI did**

- **Added `verify`:** runs typecheck, tests, then build. A single command to run before committing or in CI.
- **Added `docker:build`, `docker:run`, `docker:up` and `docker:down`.**
- **Added `k8s:up`, `k8s:deploy`, `k8s:status`, `k8s:logs` and `k8s:down`.** These are thin wrappers around `scripts/k8s-local.sh`, so the logic stays in one tested script and isn't duplicated in package.json.
- **Ran every new script end to end:**
  - `verify` passed all 25 tests.
  - Compose came up healthy.
  - `k8s:deploy` rolled out 2/2 pods, and `localhost:8080/health` returned 200.

**Kept / changed / rejected**

- **Kept:**
  - The k8s scripts call the shell script rather than inlining `kind` and `kubectl` commands. Inlining them would lose the `--context` pinning and the checks for missing tools.
  - The scripts call `bash` explicitly, so they don't depend on the file's executable bit.
- **Rejected:** a root-level `package.json` to hold these scripts. That belongs with the frontend work, where it can orchestrate both apps.

---

## 5. Combine build and start into one command

**Prompt**

> these commands are seperated combine them build and start

**Why this prompt**

The scripts from entry 4 split building and running into separate commands (`docker:build` then `docker:run`, `k8s:up` vs `k8s:deploy`, and so on). That's too many to remember. I wanted one command per target that builds and then starts.

**What the AI did**

The 12 scripts became one `start` / `stop` / `logs` set per target:

| Target | Before | After |
|---|---|---|
| Node | `start` only ran an existing `dist/` build | `start` builds first, then runs |
| Docker | `docker:build`, `docker:run`, `docker:up`, `docker:down` | `docker:start`, `docker:stop`, `docker:logs` |
| Kubernetes | `k8s:up`, `k8s:deploy`, `k8s:status`, `k8s:logs`, `k8s:down` | `k8s:start`, `k8s:stop`, `k8s:logs` |

- **`docker:start`** is `compose up --build --wait`. It builds the image and returns only once the container's health check passes.
- **`k8s:start`** maps to the script's `up` step. That step was already idempotent: it creates the cluster only if it doesn't exist, then always builds, loads and rolls out. So the same command handles both the first run and redeploys, and a separate `deploy` script isn't needed.
- **Tested all three:** `npm start`, `docker:start` and `k8s:start` against the existing cluster each returned `{"status":"ok"}` from `/health`.

**Kept / changed / rejected**

- **Kept:**
  - `build`, `dev`, `test` and `verify` stay as separate scripts. They're development steps, not ways to run the app.
  - The Dockerfile still runs `node dist/server.js` directly, not `npm start`. The image is already compiled, and running node directly keeps SIGTERM handling intact.
- **Dropped:**
  - `docker:run`, because Compose covers it.
  - `k8s:status`, because `kubectl` covers it. It's still available as `scripts/k8s-local.sh status`.

---

## 6. Frontend from my UI wireframe

**Prompt**

> *(Attached a wireframe: ticker search with autocomplete (TS → TSLA/TSM/TSCO), from/to date pickers, an Enter button, and a Graph/Table toggle showing a two-line price chart or a Date/Open/Close table)* now lets work on the frontend, I have a ui wireframe let's start on working on that

**Why this prompt**

I had designed the user flow myself and wanted the AI to implement it. I also wanted it to flag anything in the wireframe that conflicted with the spec, rather than quietly bending the API to fit.

**Conflicts the AI raised before writing code, and my decisions**

| Wireframe | Conflict | My decision |
|---|---|---|
| Date pickers like 1/1/10 → 2/1/10 | The spec says "last month". Yahoo only serves 15-minute bars for about the last 60 days. | **Filter on the client within the last month.** The API stays exactly as specified. The pickers are limited to days that have data. |
| Table columns Open / Close | The spec's JSON has `lowAverage`, `highAverage` and `volume`, not open/close. | **Use the spec's fields.** The table shows Date, Low avg, High avg and Volume. The chart shows low and high average lines. |
| Autocomplete (TS → TSLA…) | There was no symbol-search source. | **Add a backend endpoint** that proxies Yahoo's search API. |

**Backend changes**

- Checked Yahoo's `/v1/finance/search` first with `curl`. `TS` returns TSLA, TSM and others, and `tesla` returns TSLA.
- Added `GET /api/symbols/search?q=`. It follows the same pattern as the intraday endpoint:
  - a `SymbolSearchProvider` interface, kept separate from `MarketDataProvider` because a vendor may offer one without the other;
  - a Yahoo adapter;
  - a caching decorator;
  - input validation in the service.
- **Refactored to remove duplication:**
  - The User-Agent, timeout and network-error handling moved into a shared `YahooHttpClient`, which both Yahoo adapters now use.
  - The promise-caching logic was extracted into `memoizeAsync`, so both caching decorators are about 5 lines each.
  - `YAHOO_BASE_URL` is now the API origin rather than the full chart URL.
- Backend tests: 25 → **34**, all passing.

**Frontend**

- **Removed Angular SSR**, as decided in entry 1. That removed `server.ts` and the server config files, plus `@angular/ssr`, `@angular/platform-server` and `express`.
- **Added a dev proxy:** `/api` → `localhost:3000`.
- **Modern Angular 22 patterns:**
  - Standalone `OnPush` components and signal inputs.
  - `linkedSignal` resets the date range when new data arrives.
  - Data is fetched with **`httpResource`** (stable in v22). It cancels stale requests and exposes loading and error state as signals.
  - The AI checked the type definitions and found that Angular's new `debounced()` is still `@experimental`. **It deliberately used RxJS `debounceTime` instead**, to avoid an experimental API in production code.
- **The URL holds the state:** `?symbol=TSLA&view=table` can be shared, and back/forward work.
- **Wireframe → components:**
  - `SymbolSearch` implements the WAI-ARIA combobox pattern, with keyboard support and debounced suggestions.
  - `DateRange`, `DailyChart` and `DailyTable`.
  - A Graph/Table toggle.
- **Error handling:** backend problem details are turned into friendly messages, with a "Try again" button. There are separate states for loading, an invalid symbol, a symbol with no data, and an empty filtered range.
- **Chart design**, following the data-visualization skill's rules:
  - No dual axis. The wireframe's price chart is kept, and **volume is a separate chart below it**, aligned on x.
  - The colors were checked with the palette validator for color-blind safety in light and dark mode. Two light-mode colors have low contrast against the background; the legend and the table view cover that.
- Frontend tests: **36 passing.** They cover:
  - error mapping;
  - symbol validation;
  - the date filter;
  - the page's states, using `HttpTestingController`;
  - the combobox: debouncing, keyboard and mouse selection, validation and Escape.

**Kept / changed / rejected**

- **Changed: ng2-charts → Chart.js directly.** ng2-charts v11 requires `@angular/cdk` as a peer dependency just to wrap a canvas. Using Chart.js directly through a small component, with only the parts we use registered, means one dependency instead of three. Chart.js stays in the lazily loaded page chunk (about 60 kB gzipped). Initial load is about 77 kB.
- **Bugs caught by looking at screenshots** (headless Chrome, checking the empty, chart, table, error and narrow-screen states):
  - **The x positions in the price and volume charts didn't line up.** The two y-axes had different widths, and the line chart had no category offset while the bars did. Fixed with a fixed y-axis width, `offset: true`, and matching padding for the line chart's hover point.
  - **The "mobile" screenshot looked broken.** The AI found that headless Chrome enforces a **minimum 500px viewport**. It verified the real 390px layout by loading the app in a 390px-wide iframe, and the layout was fine. This was a problem with the test setup, not a CSS bug.
- **Test fixes:**
  - The page tests hung because `whenStable()` waits for pending HTTP requests that the test hadn't flushed yet. Fixed by using `TestBed.tick()` before flushing.
  - The combobox tests needed `vi.advanceTimersByTimeAsync` so that Angular's zoneless scheduler and the HTTP response delivery could run under fake timers.
- **Deferred:**
  - A Docker image and Kubernetes deployment for the frontend (an nginx image serving the build and proxying `/api`).
  - A root-level script to start both apps with one command.

---

## 7. Frontend in the kind cluster, talking to the backend

**Prompt**

> add the frontend to the kind pod and have it communicate witht the backend

**Why this prompt**

Until now only the backend ran in Kubernetes. I wanted the whole app deployed the way it would be in production, with the UI reaching the API inside the cluster.

**Design the AI chose and why I kept it**

- **The frontend's nginx forwards `/api` to the backend; the browser never calls the backend directly.** The frontend's nginx forwards `/api/*` to the backend's ClusterIP Service (`http://backend`) using cluster DNS. This means:
  - **The backend is no longer exposed outside the cluster.** Its NodePort was removed, leaving a single entry point.
  - The browser only talks to one origin, so there's no CORS and no backend URL baked into the JavaScript bundle. The same image works in every environment.
  - The **existing kind port mapping (`localhost:8080` → NodePort 30080) was reused** by moving it from the backend to the frontend. No cluster recreation was needed.
- **Frontend image:**
  - Multi-stage build: compiled with Node, served by `nginx-unprivileged`, which runs as non-root.
  - The backend address comes from a `BACKEND_URL` environment variable, filled into the nginx config at container start, so the image isn't tied to one environment.
  - nginx serves `index.html` for page routes, caches hashed files for a year and revalidates `index.html`, sends a strict CSP and security headers, and has a `/healthz` endpoint.
- **Frontend Deployment:** the same hardening as the backend (non-root, read-only root filesystem, no capabilities, seccomp), plus `emptyDir` volumes for the nginx config it renders at startup and for `/tmp`.
- **Backend `TRUST_PROXY` setting (new).** Behind nginx, every request appears to come from nginx, so the rate limiter would have treated all users as one client. `TRUST_PROXY=1` makes Express use the client address nginx puts in `X-Forwarded-For`. It defaults to 0, so a directly exposed API can't be fooled by a spoofed header. **There are two tests for this:** separate budgets per forwarded client, and the header is ignored when the setting is 0.
- Compose also runs both apps (UI on `:8081`). The kind script builds, loads and rolls out both images. Both `package.json` files have `k8s:*` and `docker:*` scripts.

**Problems found during verification, and how they were fixed**

1. **The CSP would have left the page partly unstyled in production.** Angular's critical-CSS inlining adds an inline `<script>` that switches the full stylesheet from `media="print"` to `all`, and `script-src 'self'` blocks it. I chose to **turn off `inlineCritical`** (the stylesheet is only about 2 kB) rather than weaken the CSP with `'unsafe-inline'` or hashes. I confirmed the built `index.html` has no inline scripts, and that the UI served from kind renders fully, chart included.
2. **The frontend container was unhealthy under Compose.** Docker's `tmpfs` mounts are owned by root, so nginx (uid 101) couldn't write its rendered config to `/etc/nginx/conf.d`. Fixed by mounting with `uid=101,gid=101`. Kubernetes `emptyDir` volumes are world-writable, so they weren't affected.
3. **My first zero-downtime test was invalid.** The URL wasn't quoted, so zsh treated the `?` as a wildcard and no requests were sent. When rerun properly, 600 requests during a rolling restart of both apps produced **no 5xx responses and no dropped connections**. The 147 `429`s were the rate limiter correctly capping one client at 60 searches per minute, which also showed it was counting by the forwarded client address.
4. **A NodePort rewrites the client's source IP**, so in a multi-user setting everyone would share one rate-limit budget. Added `externalTrafficPolicy: Local` to the frontend NodePort so the real client IP reaches nginx.

**Kept / changed / rejected**

- **Rejected: an Ingress controller.** With kind it means installing ingress-nginx and recreating the cluster with node labels. The frontend's nginx already handles the routing, so an Ingress would only add an extra hop locally. It would belong in a `prod` overlay.
- **Rejected: building the backend URL into the Angular environment files.** That would force a rebuild for each environment and bring back CORS.
- **Noted:** on the very first deploy, the script rolls out the newly created frontend Deployment twice (apply, then restart). It's harmless; the restart is there so later runs pick up the rebuilt `:local` images.

---

## 8. Auditing the error cases

**Prompt**

> what errors could the backend api respond with that the frontend needs to account fore besides the ticker symbol being invalid

**Why this prompt**

I wanted a full list of failure modes before polishing the UI. "Invalid ticker" was the only one I had thought about.

**What came back**

The AI listed every status the UI can receive, including some I hadn't considered:
- The **nginx proxy's own 502/504**, whose body is HTML rather than our JSON error format.
- **Status 0** (network failure).
- **Our own 429.**
- A **200 with an empty list** for a valid symbol with no trades.

It then pointed out five gaps in the frontend:
1. Autocomplete used up the same rate limit as data requests.
2. "Try again" appeared for 404/400, where retrying can't help.
3. The 429 message ignored `Retry-After`.
4. Search queries weren't checked before being sent, so some were guaranteed to get a 400.
5. There was no client-side timeout, so the UI could show "Loading…" forever against `ng serve`.

I asked for this as a question rather than a change, so I could decide what to fix. I chose all five (entry 9).

---

## 9. Fix the error gaps, and a dedicated error panel

**Prompt**

> include these, make sure to clear the graph and table and have a text box near the bottom of the page with a red border that is around the same width as the search box and search button when an error appears

**Why this prompt**

I wanted the five fixes, plus one consistent and noticeable place for errors. Before, errors appeared inside the results card, and invalid-input messages appeared as small text under the search box.

**What the AI did**

1. **Separate rate-limit budgets (backend).** The single `/api` limiter became one per endpoint: `RATE_LIMIT_PER_MINUTE` = 60 for `/api/stocks` and the new `SEARCH_RATE_LIMIT_PER_MINUTE` = 300 for `/api/symbols`. CORS now exposes `Retry-After` and `RateLimit`. A new test shows autocomplete traffic doesn't use up the intraday quota, and that a 429 carries `Retry-After`. Also added to the ConfigMap and `.env.example`.
2. **Retry only where it can help.** `describeApiError(): string` became `toErrorView(): ErrorView`, which returns a title, a message, an optional hint, whether retrying can help, and how long to wait. 400 and 404 aren't retryable and show a hint on ticker format (`BRK-B`, `7203.T`).
3. **Retry-After countdown.** It handles both formats of the header (seconds and an HTTP date). The error panel shows "Try again in 42s", disabled, and counts down. The countdown timer only runs while there's time left.
4. **Search queries are checked before sending,** with `isValidSearchQuery`, which mirrors the backend's rule.
5. **Client timeouts** on the `httpResource` requests: 30 s for data, deliberately longer than the backend's 8 s and nginx's 20 s so their more specific errors arrive first, and 10 s for search. A client timeout is reported as "Request timed out" rather than as being offline. **Before relying on this, the AI read Angular's source** to confirm what error a fetch timeout produces (status 0, caused by a `DOMException` named `TimeoutError`).
6. **The error panel I asked for:**
   - A new `ErrorPanel` component: 2px red border, a light red background, an icon, the title, the message and the hint.
   - It has the same `max-width` and centering as the search row, so it lines up exactly with the search box and button. Confirmed in a screenshot.
   - `margin-top: auto` in a flex column puts it near the bottom of the page.
   - **Any error clears the results:** `days()` is empty whenever there's an error, so the chart, table and date range all reset together.
   - **Invalid input now uses the same panel.** The search box emits a `rejected` event instead of showing its own message. The page keeps that message in a `linkedSignal`, which resets when the URL's symbol changes. The input gets a red border, and `aria-invalid` and `aria-describedby` point to the panel.

**Verification**

- **Tests:** backend 37 (was 36); frontend **62** (was 36). The new frontend tests cover:
  - error mapping;
  - parsing `Retry-After`;
  - search-query validation;
  - previous results being cleared on error;
  - no Try again for 404;
  - retry after a 502;
  - the 429 countdown, using fake `Date` and `setInterval`;
  - invalid input showing the panel.
- **Live, through the `ng serve` proxy:** the 61st data request returned `429` with `retry-after: 42` and `ratelimit: "stocks"; r=0; t=42`, while autocomplete still returned 200.
- **Screenshots** at 1280px and 500px: the red panel lines up with the search row, the results are cleared, and the hint is shown with no retry button for 404.
- Redeployed to kind; `SEARCH_RATE_LIMIT_PER_MINUTE=300` is active in the cluster.

**Kept / changed / rejected**

- **Kept** one error panel for both validation errors and request errors, so users see one consistent place for problems.
- **Changed my wording, as the AI interpreted it:** "near the bottom of the page" became the bottom of the content area, just above the footer, rather than a fixed overlay. A fixed bar would cover content on small screens.
- **Kept** 404 and 400 as not retryable: showing a button that can't help is misleading.

---

## 10. Move ticker errors next to the controls

**Prompt**

> move the error block for invalid ticker closer to the date section

**Why this prompt**

When I used the app, a "Symbol not found" message at the bottom of the page felt disconnected from the search box I needed to fix. A ticker problem should appear next to the input.

**How the AI interpreted it**

- **"Invalid ticker" covers three cases:** input rejected in the browser, the backend's 400 (badly formed) and its 404 (unknown symbol). All three mean "change what you typed".
- **I had only asked about ticker errors**, so service errors (429, 5xx, network problems, timeouts) **stay at the bottom**, as requested in entry 9. They aren't something the user fixes in the input.
- It made that split explicit by adding `category: 'input' | 'request'` to `ErrorView`, rather than inferring it from `retryable`. The two happen to line up today, but they're different ideas.

**Changes**

- Ticker errors are shown inside the controls section, right under the date pickers, still the same width as the search row. Service errors keep `margin-top: auto` at the bottom.
- **A bug the AI found while reading the template:** the search input was marked invalid (red border, `aria-invalid`) for *every* error, including "provider unavailable". It now only applies to ticker errors.
- **A bug found in the screenshot:** with a ticker error, the "Search for a ticker…" intro text appeared under the error panel. The combined condition `!inputError() && symbol()` sent the template to its final "no symbol" branch. Fixed by nesting the branches so nothing else renders while there's a ticker error, and a test now asserts it.
- Tests: frontend 62 → **73**. The new tests check where each category of error appears, that the input is only marked invalid for ticker errors, and which category each status maps to.
- Checked in screenshots: a ticker error appears under the date pickers, a service error at the bottom with the input not marked invalid. Redeployed to kind and checked again there.

---

## Manual changes (outside of AI)

<!-- Record any edits you make by hand here, with your reasoning, e.g.:
- **file** — what changed — why
-->

_None yet._
