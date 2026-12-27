import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { agreed, checked, closeOf, poolClose, tradesIn } from "../scripts/sol-prices.mjs";
import { readPriceFile } from "../src/lib/prices";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const END = 2_000_000;
const change = (userAccount: string, mint: string, amount: number) => ({
  tokenBalanceChanges: [{ userAccount, mint, rawTokenAmount: { tokenAmount: String(amount) } }],
});
const swap = (before: number, sol: number, usd: number) => ({
  timestamp: END - before,
  accountData: [change("pool", SOL, sol * 1e9), change("pool", USDC, usd * 1e6)],
});

test("a close comes only from trades, not from adding or removing both sides", () => {
  const trades = tradesIn([swap(10, -2, 200), swap(20, 1, 100), swap(30, 0.0001, -0.01)], "pool", END);
  assert.deepEqual(trades, [{ price: 100, before: 10 }]);
});

test("the close is the middle of the last 15 trades within 30 minutes, or nothing", () => {
  const at = (before: number, price: number) => ({ before, price });
  const late = Array.from({ length: 15 }, (_, i) => at(i + 1, 100 + i));
  assert.equal(closeOf([...late, ...Array.from({ length: 50 }, () => at(600, 500))]), 107);
  assert.equal(closeOf(late.slice(0, 7)), null);
  assert.equal(closeOf(late.map((t) => ({ ...t, before: 1801 }))), null);
});

test("a trade between others in the same transaction cannot set the price", () => {
  const planted = { timestamp: END - 5, accountData: [change("x", SOL, -1e9), change("x", USDC, 9999e6)] };
  assert.deepEqual(tradesIn([planted], "pool", END), []);
});

test("a day is not added without a second pool and an outside rate that agree", () => {
  assert.equal(agreed([100, 100.5], "day"), 100);
  assert.throws(() => agreed([100, 102], "day"), /disagree/);
  assert.throws(() => agreed([100], "day"), /too few/);
  assert.match(checked(100, 97, "day"), /3.1%/);
  for (const rate of [undefined, 0, NaN, 80]) assert.throws(() => checked(100, rate, "day"), /not added/);
  assert.match(checked(100, undefined, "day", 90), /11.1% from the close before/);
  assert.throws(() => checked(100, undefined, "day", 80), /not added/);
});

test("the bundled history has aligned UTC dates, real closes and explicit gaps", () => {
  const file = JSON.parse(readFileSync("public/sol-prices.json", "utf8"));
  const prices = readPriceFile(file);
  const last = Date.parse(file.start) + (file.prices.length - 1) * 86_400_000;
  assert.equal(new Date(last).toISOString().slice(0, 10), file.updated);
  assert.equal(file.start, "2021-04-20");
  assert.ok(file.updated >= "2026-12-26");
  assert.ok(file.prices.every((p: number | null) => p === null || (Number.isFinite(p) && p > 0)));
  assert.equal(prices.get("2024-02-29"), 125.669);
  assert.equal(prices.get("2025-01-01"), 193.815);
  assert.equal(prices.get("2025-01-18"), 261.495);
  assert.equal(prices.get("2025-01-19"), undefined);
  assert.equal(prices.get("2025-01-20"), 242.002);
  assert.equal(prices.get("2025-05-04"), undefined);
  assert.equal(prices.get("2025-12-31"), 124.472);
  assert.equal(prices.get("2026-12-14"), 55.867);
  assert.equal([...prices.keys()].filter((d) => d.startsWith("2025-")).length, 363);
});

test("pricing follows the cursor but counts overlapping swaps only once", async (t) => {
  const page = (first: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      signature: `swap${first + i}`,
      ...swap(first + i, -1, 100),
    }));
  const pages = [page(1, 4), page(1, 4), page(1, 4), page(4, 12)];
  const cursors: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    cursors.push(new URL(url).searchParams.get("before-signature"));
    return Response.json(pages.shift() ?? []);
  });
  assert.equal(await poolClose("test", "pool", END, "fake"), null);
  assert.equal(await poolClose("test", "pool", END, "fake"), 100);
  assert.deepEqual(cursors, [null, "swap4", null, "swap4"]);
});
