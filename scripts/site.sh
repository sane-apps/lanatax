# Shared by release.sh and publish-prices.sh
PROJECT=lanatax-site
SITE=${SITE:-https://tax.saneapps.com}
WRANGLER=${WRANGLER:-npx --yes wrangler@4.104.0}
# Everything in the built site except the price file
fingerprint() { (cd out && find . -type f ! -name sol-prices.json -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-64); }
live_commit() { $WRANGLER pages deployment list --project-name="$PROJECT" --environment=production --json 2>/dev/null | grep -o '"Source": *"[0-9a-f]*"' | head -1 | cut -d'"' -f4; }
