#!/usr/bin/env bash
set -euo pipefail

# One-command update for a deployed AppCheck server.
# Keeps PostgreSQL data, uploaded APKs, reports, and .env secrets untouched.
# Usage: ./deploy/update.sh

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f .env ]; then
  echo "ERROR: .env not found. Run ./deploy/setup.sh <your-domain> first."
  exit 1
fi

echo "Pulling latest code from git..."
git pull --ff-only

echo "Rebuilding backend & worker image..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml build backend

echo "Restarting services (database migrations run automatically on backend startup)..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d

OLLAMA_MODEL_NAME="$(grep '^OLLAMA_MODEL=' .env | cut -d= -f2- || true)"
OLLAMA_MODEL_NAME="${OLLAMA_MODEL_NAME:-qwen2.5:1.5b}"
echo "Ensuring Ollama model (${OLLAMA_MODEL_NAME}) is available..."
if ! docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T ollama ollama pull "${OLLAMA_MODEL_NAME}"; then
  echo "WARNING: Could not pull Ollama model yet. Retry later with:"
  echo "  docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T ollama ollama pull ${OLLAMA_MODEL_NAME}"
fi

DOMAIN="$(grep '^APPCHECK_DOMAIN=' .env | cut -d= -f2- || true)"
if [ -n "$DOMAIN" ]; then
  echo "Checking https://${DOMAIN}/health/ready ..."
  for i in $(seq 1 20); do
    if curl -fsS "https://${DOMAIN}/health/ready" >/dev/null 2>&1; then
      echo "UPDATE COMPLETE: AppCheck is healthy at https://${DOMAIN}"
      exit 0
    fi
    sleep 4
  done
  echo "WARNING: Containers updated, but readiness check did not pass yet."
  docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml ps
  exit 1
fi

docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml ps
