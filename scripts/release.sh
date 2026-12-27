#!/bin/bash
# Builds the pushed main branch with the newest prices and publishes it.
# Shares a lock with the daily price job, so the two can never overlap.
#   scripts/release.sh "What changed"
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/site.sh
exec 9>.publish.lock
flock -w 900 9 || { echo "The price job is still running"; exit 1; }
git fetch -q origin main
git diff --quiet HEAD && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] ||
  { echo "Release only a clean checkout of the pushed main branch"; exit 1; }
HELIUS_API_KEY=${HELIUS_API_KEY:-$(sane-secret-get HELIUS_API_KEY)} node scripts/sol-prices.mjs
npm ci --ignore-scripts --no-audit --no-fund
npm run build
git checkout -q -- public/sol-prices.json
$WRANGLER pages deploy out --project-name="$PROJECT" --branch=main --commit-hash="$(git rev-parse HEAD)" --commit-message="$1"
echo "$(git rev-parse HEAD) $(fingerprint)" >.published
echo "Published $(git rev-parse --short HEAD)"
