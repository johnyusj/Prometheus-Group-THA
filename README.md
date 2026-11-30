# Intraday Market Data

A full-stack app that gets intraday stock data from Yahoo Finance and shows it summarized by trading day.

| Path | What it is |
|---|---|
| [`backend/`](backend/) | Node.js + TypeScript (Express 5) REST API |
| [`frontend/`](frontend/) | Angular UI *(in progress)* |
| [`deploy/`](deploy/) | Kubernetes manifests (Kustomize) and the local kind cluster config |
| [`scripts/k8s-local.sh`](scripts/k8s-local.sh) | Script to run the backend on a local Kubernetes cluster |
| [`PROMPT_LOG.md`](PROMPT_LOG.md) | Log of the AI prompts used to build this project |

## API

### `GET /api/stocks/{symbol}/intraday`

Takes the last month of 15-minute bars for `{symbol}` (regular trading hours only) and groups them by trading day. Days are in the **exchange's local timezone**. Each day reports:

- `lowAverage` / `highAverage`: the mean of that day's bar lows / highs, rounded to 4 decimal places.
- `volume`: the total volume for the day.

```json
[
  { "day": "2026-11-02", "lowAverage": 406.201, "highAverage": 408.9048, "volume": 39849689 }
]
```

Errors are returned as [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) `application/problem+json`:

| Status | When |
|---|---|
| 400 | The symbol is badly formed |
| 404 | Yahoo has no data for the symbol |
| 429 | The client exceeded the rate limit |
| 502 / 504 | Yahoo failed / timed out |

`GET /health` is used for liveness and readiness checks.

## Running the backend

There are three ways to run it. All of them serve the same API.

### 1. Node (development)

Requires Node.js 22 or later.

```bash
cd backend
npm install
cp .env.example .env   # optional – every setting has a sensible default
npm run dev            # http://localhost:3000, reloads on file changes
npm test               # unit + HTTP tests
```

### 2. Docker

Requires Docker.

```bash
docker compose up --build    # http://localhost:3000
```

### 3. Kubernetes on Docker (kind)

Requires Docker, [kind](https://kind.sigs.k8s.io/) and kubectl. On macOS: `brew install kind kubectl`.

```bash
scripts/k8s-local.sh up       # create cluster, build + load image, deploy  → http://localhost:8080
scripts/k8s-local.sh deploy   # rebuild and roll out after code changes
scripts/k8s-local.sh status   # pods / service
scripts/k8s-local.sh logs     # tail logs from all replicas
scripts/k8s-local.sh down     # delete the cluster
```

Try it:

```bash
curl http://localhost:8080/api/stocks/TSLA/intraday
```

What gets deployed:

- **2 replicas**, with rolling updates (`maxUnavailable: 0`) and readiness, liveness and startup probes.
- A `preStop` delay plus graceful SIGTERM handling, so a redeploy doesn't drop requests.
- **Hardened pods:** non-root user, read-only root filesystem, all Linux capabilities dropped, `RuntimeDefault` seccomp profile, and no service-account token mounted.
- Configuration from a ConfigMap (`deploy/k8s/base/configmap.yaml`).
- The `local` overlay exposes the Service as NodePort `30080`, which kind maps to `localhost:8080`.

> **Note:** `kind create cluster` sets your kubectl current context to `kind-intraday-market-data`. The script always passes `--context` explicitly, so it never touches other clusters. Switch back with `kubectl config use-context <previous>`.

### npm scripts (from `backend/`)

Each `start` script builds and then runs, so a single command is enough:

| Target | Build + start | Stop | Logs |
|---|---|---|---|
| Node | `npm start` (port 3000) | Ctrl-C | stdout |
| Docker | `npm run docker:start` (port 3000) | `npm run docker:stop` | `npm run docker:logs` |
| Kubernetes (kind) | `npm run k8s:start` (port 8080) | `npm run k8s:stop` | `npm run k8s:logs` |

- `npm run k8s:start` creates the cluster if it doesn't exist, then builds the image, loads it into the cluster and rolls out the pods. Run it again after code changes to redeploy.
- `npm run docker:start` waits until the container's health check passes before returning.
- Other scripts: `npm run dev` (hot reload), `npm run build`, `npm test`, `npm run verify` (typecheck, tests and build).

### Configuration

Settings come from environment variables and are validated at startup. See [`backend/.env.example`](backend/.env.example) for the full list.

### Known limitations

- The response cache and the rate limiter are **in memory, per replica**. With more than one replica, each pod keeps its own cache and its own rate-limit counts. A shared store such as Redis is the next step; the `Cache` interface is already in place for that.
- Behind an ingress or load balancer, Express's `trust proxy` setting needs to be configured. Otherwise the rate limiter sees the proxy's IP instead of the client's.
