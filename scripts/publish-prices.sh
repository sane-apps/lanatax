#!/bin/bash
# Daily job: adds the newest SOL close to the site that is already published.
#
# It never builds. It changes one file in the last release's `out` folder and
# publishes that folder again, so code merged since then is not released by it.
# Release from this same folder, and write the commit to .published-commit:
#   node scripts/sol-prices.mjs && npm run build && <deploy> && git rev-parse HEAD > .published-commit
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
PROJECT=lanatax-site
SITE=${SITE:-https://tax.saneapps.com}
WRANGLER=${WRANGLER:-npx --yes wrangler@4.104.0}
ALERT=${ALERT:-$HOME/SaneApps/infra/SaneProcess/scripts/agent_send.sh}
LOG=$PWD/prices.log
export SOL_PRICES_FILE=$PWD/out/sol-prices.json

fail() {
  echo "$(date -u +%FT%TZ) FAILED: $1" | tee -a "$LOG"
  "$ALERT" note agents LanaTax "Daily SOL price update for tax.saneapps.com failed: $1. The page still works; rows for the missing days show N/A. Fix the cause, then run: systemctl --user start lanatax-prices.service" \
    --from lanatax-prices --path "$LOG" --done-when "curl -s $SITE/sol-prices.json shows yesterday (UTC) as updated" ||
    echo "$(date -u +%FT%TZ) the alert could not be sent either" >>"$LOG"
  exit 1
}
newest() { grep -o '"updated":"[0-9-]*"' | cut -d'"' -f4; }

yesterday=$(date -u -d yesterday +%F)
[ "$(curl -sf --max-time 30 "$SITE/sol-prices.json" | newest)" = "$yesterday" ] && { echo "Already has $yesterday"; exit 0; }

commit=$(cat .published-commit 2>/dev/null) || fail "no .published-commit in $PWD"
live=$($WRANGLER pages deployment list --project-name="$PROJECT" --environment=production --json 2>/dev/null | grep -o '"Source": *"[0-9a-f]*"' | head -1 | cut -d'"' -f4)
[ -n "$live" ] || fail "could not read which version is live"
case $commit in "$live"*) ;; *) fail "the live version ($live) was not released from this folder ($commit), so publishing would put an old one back" ;; esac

result=$(HELIUS_API_KEY=${HELIUS_API_KEY:-$(sane-secret-get HELIUS_API_KEY 2>/dev/null)} node scripts/sol-prices.mjs 2>&1) || { result=$(tail -1 <<<"$result"); fail "${result#FAILED: }"; }
echo "$result" | tee -a "$LOG"

$WRANGLER pages deploy out --project-name="$PROJECT" --branch=main --commit-hash="$commit" --commit-message="SOL prices to $yesterday" --commit-dirty=true >>"$LOG" 2>&1 || fail "publishing failed"
for _ in $(seq 40); do
  [ "$(curl -sf --max-time 20 "$SITE/sol-prices.json" | newest)" = "$yesterday" ] && { echo "$(date -u +%FT%TZ) live to $yesterday" | tee -a "$LOG"; exit 0; }
  sleep 15
done
fail "published, but the site still serves older prices after 10 minutes"
