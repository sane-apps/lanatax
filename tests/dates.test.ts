// npm test runs this file with the computer set to US Eastern, UTC and Tokyo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { generateCsv } from "../src/lib/csv";
import { monthlyCounts } from "../src/lib/months";
import type { TaxEvent } from "../src/lib/types";
import { formatDate, formatDateShort } from "../src/lib/utils";

const first = Date.UTC(2025, 0, 1, 0, 0, 0) / 1000;
const last = Date.UTC(2025, 11, 31, 23, 59, 59) / 1000;
const now = new Date("2026-12-27T12:00:00Z");

const event = (timestamp: number): TaxEvent => ({
  date: new Date(timestamp * 1000),
  type: "BUY",
  direction: "In",
  asset: "SOL",
  assetAddress: "",
  amount: "1",
  purchaseCostUsd: null,
  proceedsUsd: null,
  valueUsd: null,
  txSignature: "FAKE",
  description: "made up",
  flag: "",
  unpriced: false,
});

test("the first and last second of 2025 are dated 2025 in the CSV", () => {
  const csv = generateCsv([event(first), event(last)]);
  assert.match(csv, /\n2025-01-01 00:00:00,BUY/);
  assert.match(csv, /\n2025-12-31 23:59:59,BUY/);
});

test("the timeline and preview dates are UTC", () => {
  assert.equal(formatDate(first), "Jan 1, 2025 00:00 UTC");
  assert.equal(formatDate(last), "Dec 31, 2025 23:59 UTC");
  assert.equal(formatDateShort(first), "Jan 1, 2025");
});

test("the chart runs January to December and shows quiet months as zero", () => {
  const months = monthlyCounts([{ timestamp: last }, { timestamp: first }], now);
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], { month: "2025-01", count: 1 });
  assert.deepEqual(months[5], { month: "2025-06", count: 0 });
  assert.deepEqual(months[11], { month: "2025-12", count: 1 });
});

test("this year's chart stops at this month", () => {
  const months = monthlyCounts([{ timestamp: Date.UTC(2026, 1, 3) / 1000 }], new Date("2026-04-10T00:00:00Z"));
  assert.deepEqual(months.map((m) => m.count), [0, 1, 0, 0]);
  assert.deepEqual(monthlyCounts([], now), []);
});
