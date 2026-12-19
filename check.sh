#!/bin/bash
# Everything that must pass before a deploy. Run it by hand before pushing.
#
#   ./check.sh          unit, integration and browser tests
#   ./check.sh --fast   skip the browser tests (about 5 minutes) while iterating
#
# Integration tests need MongoDB (`docker compose up -d mongo`). Browser tests need the whole
# local stack: ./local-dev.sh plus the transfer.zip-node storage server.
set -euo pipefail
cd "$(dirname "$0")"

step() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }

if [ -n "$(git status --porcelain 2>/dev/null)" ]; then
  echo "Note: uncommitted changes are part of this check."
fi

step "Unit tests"
(cd next && npm run --silent test:run)

step "Integration tests (real MongoDB)"
(cd next && npm run --silent test:integration)

if [ "${1:-}" = "--fast" ]; then
  printf '\n\033[1;33mUnit and integration tests passed. Browser tests were skipped.\033[0m\n'
  exit 0
fi

step "Browser tests (one headless browser against the local stack)"
(cd next && npm run --silent test:browser)

printf '\n\033[1;32mAll checks passed.\033[0m\n'
