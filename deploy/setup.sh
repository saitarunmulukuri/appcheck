#!/usr/bin/env bash
set -euo pipefail

# One-command first-time setup for AppCheck on an Ubuntu 22.04/24.04 VPS.
# Usage: ./deploy/setup.sh appcheck.yourdomain.com

if [ "${1:-}" = "" ]; then
  echo "Usage: ./deploy/setup.sh <your-domain>"
  echo "Example: ./deploy/setup.sh appcheck.duckdns.org"
  exit 1
fi

DOMAIN="$1"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker "$USER" || true
  echo "Docker installed. If the next command fails with permission denied, log out/in and re-run."
fi

if [ ! -f .env ]; then
  echo "Creating .env with strong random secrets (chmod 600)..."
  PG_PASS="$(openssl rand -hex 24)"
  REDIS_PASS="$(openssl rand -hex 24)"
  MOBSF_KEY="$(openssl rand -hex 32)"
  APP_KEY="$(openssl rand -hex 32)"

  umask 077
  cat > .env <<EOF
APPCHECK_DOMAIN=${DOMAIN}
ENVIRONMENT=production
CORS_ORIGINS=https://${DOMAIN}
SYNC_FALLBACK=false
SQLITE_BUSY_TIMEOUT_MS=10000
UPLOAD_DIR=./uploads
REPORTS_DIR=./reports

POSTGRES_USER=appcheck
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=appcheck
DATABASE_URL=postgresql+psycopg://appcheck:${PG_PASS}@postgres:5432/appcheck

REDIS_PASSWORD=${REDIS_PASS}
REDIS_URL=redis://:${REDIS_PASS}@redis:6379/0

MOBSF_BASE_URL=http://mobsf:8000
MOBSF_API_KEY=${MOBSF_KEY}
ENGINE_TIMEOUT_SECONDS=300

APPCHECK_API_KEY=${APP_KEY}

MAX_APK_SIZE_BYTES=314572800
MAX_ZIP_ENTRIES=20000
MAX_ZIP_UNCOMPRESSED_BYTES=524288000
EOF
  chmod 600 .env
  echo ".env created. Retrieve your mobile app API key later with: grep '^APPCHECK_API_KEY=' .env"
else
  echo ".env already exists; keeping existing credentials and data."
fi

echo "Building AppCheck backend & worker image..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml build backend

echo "Starting PostgreSQL, Redis, MobSF, Backend, Worker, Ollama, and Caddy (HTTPS)..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d

echo "Pulling lightweight Ollama model (qwen2.5:1.5b) for 24/7 laptop-free AI assistant..."
docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml exec -T ollama ollama pull qwen2.5:1.5b || echo "WARNING: Ollama model pull can be retried later via ./deploy/update.sh"

echo "Waiting for AppCheck readiness..."
for i in $(seq 1 30); do
  if curl -fsS "https://${DOMAIN}/health/ready" >/dev/null 2>&1; then
    echo "SUCCESS: AppCheck is live at https://${DOMAIN}"
    exit 0
  fi
  sleep 5
done

echo "Stack started, but https://${DOMAIN}/health/ready did not respond yet."
echo "Check DNS A-record, ports 80/443, and container logs:"
echo "  docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml ps"
echo "  docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml logs --tail 50 caddy backend mobsf"
exit 1
