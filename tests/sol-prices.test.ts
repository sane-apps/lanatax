import assert from "node:assert/strict";
import { test } from "node:test";
import { agreed, checked, closeOf, tradesIn } from "../scripts/sol-prices.mjs";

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
