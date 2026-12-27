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

`public/sol-prices.json` holds one SOL price in US dollars per UTC day. It is our own calculation from trades recorded on the Solana blockchain, which is a public record, so there is no exchange or price site whose terms limit storing or publishing it. We dedicate the file to the public domain (CC0 1.0).

- **Close of a day:** the median of the last 15 SOL trades against USDC before midnight UTC, all within the last 30 minutes. A day with fewer than 8 such trades has no price. For March 10 to 13, 2023, when USDC traded below a dollar, USDT trades are used instead.
- **Trades are read through** the Helius API from public Raydium and Orca pools.
- **No price** means N/A on the page and in the CSV. A neighboring day's price is never used, and totals say that they are incomplete.
- **Daily update:** `scripts/publish-prices.sh` adds yesterday's close. A day is added only if two pools agree within 1% and the CC0 rates of [exchange-api](https://github.com/fawazahmed0/exchange-api) are within 8%. If that project skipped the day, the close must be within 15% of the one before. Those rates are only a check and are not published here.
- **Purchase Cost** is what was paid for the units bought in that row. LanaTax does not match sales to earlier purchases, so it is not the cost basis of a sale.

## Privacy

- Wallet lookups happen against Helius when you request them
- Wallet address, API key, selected tax year, and cached transactions stay in local browser storage
- No account or sign-up flow is required

## Deployment

Production metadata points at [tax.saneapps.com](https://tax.saneapps.com). Release a pushed `main` with `scripts/release.sh "What changed"`.
