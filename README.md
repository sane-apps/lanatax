# LanaTax

Free local-first Solana tax calculator and CSV exporter.

LanaTax lets you paste a Solana wallet address, fetch transaction history through Helius, review the activity in a browser UI, and export tax-ready CSV data for tools like Koinly and CoinLedger.

## What It Does

- Fetches Solana transaction history for a wallet
- Filters results by tax year
- Shows summary stats, transaction tabs, and progress while loading
- Exports CSV data for tax workflows
- Stores wallet, API key, tax year, and cached results in local browser storage

## Stack

- Next.js 16
- React 19
- Solana wallet adapter + `@solana/web3.js`
- Helius API for transaction history
- Recharts for charts and reporting views

## Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Other useful commands:

```bash
npm run lint
npm run build
```

## Prices and Purchase Cost

`public/sol-prices.json` holds estimated SOL prices in US dollars, one slot per UTC day starting April 20, 2021. A null slot means no reliable close. The file contains estimates computed from public Solana trades. Exchange reference prices are used only for checks and are excluded from the file. We dedicate the file to the public domain (CC0 1.0).

- The historical estimate uses the median of up to 15 recent SOL trade observations before midnight UTC, with at least eight in the last 30 minutes. On quiet days the backfill combines pools, then uses five observations within two hours if necessary. The records can include both sides of a swap. They do not establish a count of distinct trades. For March 10–13, 2023 the backfill uses USDT in place of USDC.
- The historical check excludes closes more than 2% from the saved Coinbase SOL-USD close where both exist. The first 58 days predate that reference. Missing dates stay in place so later prices never shift.
- **Trades are read through** the Helius API from public Raydium and Orca pools.
- **No price** means N/A on the page and in the CSV. A neighboring day's price is never used, and totals say that they are incomplete.
- The daily updater reads up to eight pages per pool for at least eight distinct swaps in the last 30 minutes. It uses up to 15 trades from each pool. Two pools must agree within 1% and the next day's CC0 rate from [exchange-api](https://github.com/fawazahmed0/exchange-api) must be within 8%. If the rate is still missing two days later, the close must be within 15% of the last available close.
- **Purchase Cost** is what was paid for the units bought in that row. LanaTax does not match sales to earlier purchases, so it is not the cost basis of a sale.

## Tax Export reminder

Set `NEXT_PUBLIC_EXPORT_RELEASE_DATE` to the actual release day in UTC (`YYYY-MM-DD`) before building. Without a date, the reminder refers to older exports without naming a day. It appears only in Tax Export, remembers dismissal in this browser and expires on May 1, 2027 UTC.

## Privacy

- Wallet lookups happen against Helius when you request them
- Wallet address, API key, selected tax year, and cached transactions stay in local browser storage
- No account or sign-up flow is required

## Deployment

Production metadata points at [tax.saneapps.com](https://tax.saneapps.com). Release a pushed `main` with `scripts/release.sh "What changed"`.
