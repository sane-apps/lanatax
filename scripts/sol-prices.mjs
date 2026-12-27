// Appends days through yesterday (UTC). Historical gaps stay null.
//
//   HELIUS_API_KEY=... node scripts/sol-prices.mjs
//
// The close of a day is our own calculation from trades recorded on the Solana
// blockchain: the median of the last 15 SOL trades against USDC before midnight
// UTC, all within the last 30 minutes, in the first pool below that has at
// least 8 of them. A second pool must agree within 1%, and an outside rate must
// be near, or the day is not added. No exchange or price site's data is
// published. One day usually costs two or three Helius calls (100 credits each).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DAY = 86_400_000;
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
// Each pool with the owner of its two vaults.
const POOLS = [
  ["Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE"], // Orca, 0.05% fee
  ["3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv", "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv"], // Raydium concentrated
  ["58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2", "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1"], // Raydium
];
const POOLS_AGREE = 0.01;
const WINDOW = 30 * 60;
const FEWEST = 8;
const LATEST = 15;
const MOST_PAGES = 8;
// Public-domain (CC0) daily rates, used only to catch a wrong close. They are
// taken some time after midnight, so they can honestly differ by a few percent.
const CHECK_LIMIT = 0.08;
const SKIPPED_LIMIT = 0.15;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** One price per transaction, from what the pool itself gained and gave. */
export function tradesIn(transactions, vaultOwner, end) {
  return transactions.flatMap((tx) => {
    if (tx.transactionError) return [];
    const pool = { [SOL]: 0, [USDC]: 0 };
    for (const change of (tx.accountData ?? []).flatMap((a) => a.tokenBalanceChanges ?? [])) {
      if (change.userAccount === vaultOwner && change.mint in pool) {
        pool[change.mint] += Number(change.rawTokenAmount.tokenAmount);
      }
    }
    const sol = pool[SOL] / 1e9;
    const usd = pool[USDC] / 1e6;
    return sol * usd < 0 && Math.abs(usd) > 5 ? [{ price: -usd / sol, before: end - tx.timestamp }] : [];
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

/** Reads back from midnight until there are enough trades. Many records are not trades. */
export async function poolClose(pool, vaultOwner, end, key) {
  const trades = [];
  const seen = new Set();
  let before = "";
  for (let page = 0; page < MOST_PAGES; page++) {
    const found = await getJson(
      `https://api.helius.xyz/v0/addresses/${pool}/transactions?api-key=${key}&limit=100&lt-time=${end}${before}`
    );
    if (!found?.length) break;
    // A repeated cursor or overlapping page must never count a trade twice.
    const fresh = found.filter(({ signature }) => {
      if (!signature || seen.has(signature)) return false;
      seen.add(signature);
      return true;
    });
    if (!fresh.length) break;
    trades.push(...tradesIn(fresh, vaultOwner, end));
    const oldest = found.at(-1);
    if (!oldest.signature || trades.length >= LATEST || end - oldest.timestamp > WINDOW || page + 1 === MOST_PAGES) break;
    before = `&before-signature=${oldest.signature}`;
    await wait(600);
  }
  return closeOf(trades);
}

async function dayClose(day, key) {
  const end = day / 1000 + 86_400;
  const closes = [];
  for (const [pool, vaultOwner] of POOLS) {
    const close = await poolClose(pool, vaultOwner, end, key);
    if (close != null) closes.push(close);
    if (closes.length === 2) break;
    await wait(600);
  }
  return agreed(closes, iso(day));
}

/** The first close, if the second one backs it up. */
export function agreed(closes, name) {
  if (closes.length < 2) throw new Error(`${name}: too few trades found for a close backed by two pools`);
  const gap = Math.abs(closes[0] / closes[1] - 1);
  if (!(gap <= POOLS_AGREE)) throw new Error(`${name}: two pools disagree, ${closes.join(" and ")}, not added`);
  return closes[0];
}

/**
 * Stops when the outside rate is far away or missing. That project skips a day
 * now and then, so once a day is two days old and still has no rate, the close
 * may be compared with the one before it instead.
 */
export function checked(close, rate, name, previous = null) {
  const [other, limit, what] = previous ? [previous, SKIPPED_LIMIT, "the close before"] : [rate, CHECK_LIMIT, "the outside rate"];
  const gap = Math.abs(close / other - 1);
  if (!(other > 0 && gap <= limit)) {
    throw new Error(`${name}: our close ${close} could not be confirmed by ${what} (${other ?? "missing"}), not added`);
  }
  return `${(gap * 100).toFixed(1)}% from ${what}`;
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
    const rates = await getJson(
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${iso(day + DAY)}/v1/currencies/sol.min.json`
    );
    const rate = rates?.sol?.usd;
    const skipped = !rate && today - day >= 2 * DAY;
    console.log(iso(day), close, checked(close, rate, iso(day), skipped ? file.prices.findLast((p) => p) : null));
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
