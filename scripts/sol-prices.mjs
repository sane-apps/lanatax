// Adds the missing days, up to yesterday (UTC), to public/sol-prices.json.
//
//   HELIUS_API_KEY=... node scripts/sol-prices.mjs
//
// The close of a day is our own calculation from trades recorded on the Solana
// blockchain: the median of the last 15 SOL trades against USDC before midnight
// UTC, all within the last 30 minutes, in the first pool below that has at
// least 8 of them. No exchange or price site's data is published.
// One day costs one to three Helius calls (100 credits each).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DAY = 86_400_000;
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const POOLS = [
  "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", // Orca, 0.05% fee
  "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv", // Raydium concentrated
  "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2", // Raydium
];
const WINDOW = 30 * 60;
const FEWEST = 8;
const LATEST = 15;
// Public-domain (CC0) daily rates, used only to catch a wrong close. They are
// taken some time after midnight, so they can honestly differ by a few percent.
const CHECK_LIMIT = 0.08;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Everyone whose SOL and dollars moved opposite ways in one transaction traded. */
export function tradesIn(transactions, end) {
  return transactions.flatMap((tx) => {
    const owners = {};
    for (const change of (tx.accountData ?? []).flatMap((a) => a.tokenBalanceChanges ?? [])) {
      if (change.mint !== SOL && change.mint !== USDC) continue;
      const owner = (owners[change.userAccount] ??= { [SOL]: 0, [USDC]: 0 });
      owner[change.mint] += Number(change.rawTokenAmount.tokenAmount);
    }
    return Object.values(owners)
      .map((o) => ({ sol: o[SOL] / 1e9, usd: o[USDC] / 1e6 }))
      .filter((o) => o.sol * o.usd < 0 && Math.abs(o.usd) > 5)
      .map((o) => ({ price: -o.usd / o.sol, before: end - tx.timestamp }));
  });
}

/** Null when there were too few trades to say. */
export function closeOf(trades) {
  const recent = trades.filter((t) => t.before > 0 && t.before <= WINDOW);
  if (recent.length < FEWEST) return null;
  const prices = recent
    .sort((a, b) => a.before - b.before)
    .slice(0, LATEST)
    .map((t) => t.price)
    .sort((a, b) => a - b);
  const middle = prices.length >> 1;
  const median = prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;
  return Number(median.toPrecision(6));
}

async function getJson(url, tries = 6) {
  for (let i = 1; ; i++) {
    let problem;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) return await res.json();
      problem = `answered ${res.status}`;
      if (res.status === 404) return null;
    } catch (err) {
      problem = err.name;
    }
    // Never put the address in the message: it carries the key.
    if (i === tries) throw new Error(`${new URL(url).hostname} ${problem}`);
    await wait(1500 * i);
  }
}

async function dayClose(day, key) {
  const end = day / 1000 + 86_400;
  for (const pool of POOLS) {
    const found = await getJson(
      `https://api.helius.xyz/v0/addresses/${pool}/transactions?api-key=${key}&limit=100&lt-time=${end}`
    );
    const close = closeOf(tradesIn(found ?? [], end));
    if (close != null) return close;
    await wait(600);
  }
  return null;
}

async function check(day, close) {
  const rates = await getJson(
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${iso(day + DAY)}/v1/currencies/sol.min.json`
  );
  const other = rates?.sol?.usd;
  if (!other) return "no second source";
  const gap = Math.abs(close / other - 1);
  if (gap > CHECK_LIMIT) {
    throw new Error(`${iso(day)}: our close ${close} is ${(gap * 100).toFixed(1)}% away from the second source, not added`);
  }
  return `${(gap * 100).toFixed(1)}% from the second source`;
}

async function main() {
  const key = process.env.HELIUS_API_KEY;
  if (!key) throw new Error("HELIUS_API_KEY is not set");
  const path = process.env.SOL_PRICES_FILE ?? fileURLToPath(new URL("../public/sol-prices.json", import.meta.url));
  const file = JSON.parse(readFileSync(path, "utf8"));
  const today = Date.parse(iso(Date.now()));

  for (;;) {
    const day = Date.parse(file.start) + file.prices.length * DAY;
    if (day >= today) break;
    const close = await dayClose(day, key);
    if (close == null) throw new Error(`${iso(day)}: too few trades found for a close`);
    console.log(iso(day), close, await check(day, close));
    file.prices.push(close);
    file.updated = iso(day);
    writeFileSync(path, JSON.stringify(file) + "\n");
  }
  console.log(`Prices run to ${file.updated}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`FAILED: ${err.message}`);
    process.exit(1);
  });
}
