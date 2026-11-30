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

## Manual changes (outside of AI)

<!-- Record any edits you make by hand here, with your reasoning, e.g.:
- **file** — what changed — why
-->

_None yet._
