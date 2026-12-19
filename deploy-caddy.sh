#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

compose() {
  docker compose -f docker-compose.yml -f docker-compose.caddy.yml "$@"
}

# Build everything before changing running services. The new worker must guard cleanup
# before Next starts accepting transfers with automatic extensions.
compose config --quiet
compose build
compose up -d --no-build --wait --wait-timeout 90 mongo worker
compose up -d --no-build --wait --wait-timeout 120
