#!/usr/bin/env bash
# Run the backend on a local Kubernetes-in-Docker (kind) cluster.
#
#   scripts/k8s-local.sh up       create cluster (if needed), build + load image, deploy
#   scripts/k8s-local.sh deploy   rebuild + load image and roll out (cluster must exist)
#   scripts/k8s-local.sh status   show pods and services
#   scripts/k8s-local.sh logs     tail backend logs
#   scripts/k8s-local.sh down     delete the cluster
#
# Every kubectl call pins --context to the kind cluster, so this script can never
# touch any other cluster in your kubeconfig, whatever your current context is.
set -euo pipefail

CLUSTER="intraday-market-data"
CONTEXT="kind-${CLUSTER}"
NAMESPACE="intraday-market-data"
IMAGE="intraday-market-data-api:local"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

kc() { kubectl --context "${CONTEXT}" "$@"; }

require() {
  for tool in "$@"; do
    command -v "${tool}" >/dev/null || { echo "error: '${tool}' is not installed" >&2; exit 1; }
  done
  docker info >/dev/null 2>&1 || { echo "error: Docker daemon is not running" >&2; exit 1; }
}

cluster_exists() { kind get clusters 2>/dev/null | grep -qx "${CLUSTER}"; }

create_cluster() {
  if cluster_exists; then
    echo "==> kind cluster '${CLUSTER}' already exists"
  else
    echo "==> Creating kind cluster '${CLUSTER}'"
    kind create cluster --config "${ROOT}/deploy/kind/cluster.yaml"
  fi
}

deploy() {
  cluster_exists || { echo "error: cluster '${CLUSTER}' not found; run '$0 up'" >&2; exit 1; }
  echo "==> Building ${IMAGE}"
  docker build -t "${IMAGE}" "${ROOT}/backend"
  echo "==> Loading image into kind"
  kind load docker-image "${IMAGE}" --name "${CLUSTER}"
  echo "==> Applying manifests"
  kc apply -k "${ROOT}/deploy/k8s/overlays/local"
  # Same tag every build, so force new pods to pick up the freshly loaded image.
  kc -n "${NAMESPACE}" rollout restart deployment/backend
  kc -n "${NAMESPACE}" rollout status deployment/backend --timeout=120s
  echo
  echo "Backend is up:  curl http://localhost:8080/api/stocks/TSLA/intraday"
}

case "${1:-}" in
  up)     require docker kind kubectl; create_cluster; deploy ;;
  deploy) require docker kind kubectl; deploy ;;
  status) kc -n "${NAMESPACE}" get pods,svc -o wide ;;
  logs)   kc -n "${NAMESPACE}" logs -f -l app.kubernetes.io/component=backend --max-log-requests=10 ;;
  down)   require kind; kind delete cluster --name "${CLUSTER}" ;;
  *)      sed -n '2,11p' "$0"; exit 1 ;;
esac
