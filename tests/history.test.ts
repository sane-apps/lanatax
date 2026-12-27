// Every wallet and transaction here is made up. No test touches the network.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { csvFileName, generateCsv } from "../src/lib/csv";
import { choiceCoverage, loadHistory, transactionsIn, yearTabs } from "../src/lib/history";
import { mapTransactionsToTaxEvents } from "../src/lib/tax-mapper";
import type { HeliusTransaction, WalletHistory } from "../src/lib/types";
import { defaultTaxYear, pickerYears, readChoice, saveChoice } from "../src/lib/years";
import { keep } from "../src/hooks/use-history";
import { exportNotice } from "../src/lib/export-notice";

const ME = "MeMeMeMeMeMeMeMeMeMeMeMeMeMeMeMe";
const now = new Date("2026-12-27T12:00:00Z");

test("the export reminder uses the configured UTC release day through April 30", () => {
  const notice = (time: string) => exportNotice(new Date(time), "2027-01-04");
  assert.equal(notice("2027-01-03T23:59:59Z"), null);
  assert.match(notice("2027-01-04T00:00:00Z")!, /Jan 4, 2027/);
  assert.match(notice("2027-04-30T23:59:59Z")!, /Download it again/);
  assert.equal(notice("2027-05-01T00:00:00Z"), null);
  assert.match(exportNotice(now, "")!, /older CSV/);
  assert.equal(exportNotice(now, "2026-02-30"), null);
});
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const RENT = 2_039_280;
let slot = 1000;
function tx(date: string, lamports: number, extra: Partial<HeliusTransaction> = {}): HeliusTransaction {
  slot--; // newest first
  return {
    signature: `FAKE${slot}`, description: "", type: "TRANSFER", source: "", fee: 5000, feePayer: ME, slot,
    timestamp: Date.parse(date) / 1000, nativeTransfers: [], tokenTransfers: [], transactionError: null, events: {},
    accountData: [{ account: ME, nativeBalanceChange: lamports - 5000, tokenBalanceChanges: [] }],
    ...extra,
  };
}
const deposit = (date: string, sign: 1 | -1) =>
  tx(date, -sign * RENT, {
    type: "UNKNOWN",
    nativeTransfers: [{ fromUserAccount: sign > 0 ? ME : "box", toUserAccount: sign > 0 ? "box" : ME, amount: RENT }],
    accountData: [
      { account: ME, nativeBalanceChange: -sign * RENT - 5000, tokenBalanceChanges: [] },
      { account: "box", nativeBalanceChange: sign * RENT, tokenBalanceChanges: [] },
    ],
  });

/** Serves the history one transaction a page, and fails from page `failAt` on. */
function serve(all: HeliusTransaction[], failAt = Infinity) {
  const asked: (string | null)[] = [];
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    if (init?.method === "POST") return new Response(JSON.stringify({ result: [] }));
    const before = new URL(input).searchParams.get("before-signature");
    asked.push(before);
    if (asked.length > failAt) return new Response("", { status: 500 });
    const at = before ? all.findIndex((t) => t.signature === before) + 1 : 0;
    return new Response(JSON.stringify(all.slice(at, at + 1)));
  }) as typeof fetch;
  return asked;
}

const years = () => [
  tx("2026-01-01T00:00:00Z", 5e8),
  deposit("2025-12-31T23:59:59Z", -1),
  tx("2025-01-01T00:00:00Z", -2e8),
  deposit("2024-12-31T23:59:59Z", 1),
  tx("2022-06-01T10:00:00Z", 1e9),
];

test("a wallet with no history, one year, or several", async () => {
  serve([]);
  const empty = (await loadHistory(ME, "key", null)).history;
  assert.deepEqual([empty.complete, empty.transactions.length, yearTabs(empty, 2025, now).map((t) => t.year)], [true, 0, [2025]]);

  serve([tx("2025-03-01T00:00:00Z", 1)]);
  const one = (await loadHistory(ME, "key", null)).history;
  assert.deepEqual(yearTabs(one, 2025, now), [{ year: 2025, count: 1, coverage: "full" }]);

  serve(years());
  const several = (await loadHistory(ME, "key", null)).history;
  assert.deepEqual(yearTabs(several, 2025, now).map((t) => [t.year, t.count]), [[2026, 1], [2025, 2], [2024, 1], [2022, 1]]);
  assert.equal(choiceCoverage(several, "all"), "full");
});

test("each year's rows are exactly its rows in All years", async () => {
  serve(years());
  const { history } = await loadHistory(ME, "key", null);
  const rows = (choice: number | "all") =>
    mapTransactionsToTaxEvents(transactionsIn(history, choice), ME, new Map(), undefined, history.transactions);
  assert.deepEqual([2022, 2023, 2024, 2025, 2026].flatMap(rows), rows("all"));
  // Paid in 2024, back in 2025: still a deposit when 2025 is looked at alone.
  assert.ok(rows(2025).some((r) => r.type === "RENT_RETURNED"));
});

test("a failure half way keeps what arrived, says so, and carries on from there", async () => {
  const all = years();
  serve(all, 3);
  const first = await loadHistory(ME, "key", null);
  assert.match(first.stopped ?? "", /error 500/);
  assert.equal(first.history.complete, false);
  assert.deepEqual(
    [2026, 2025, 2024, 2022].map((y) => choiceCoverage(first.history, y)),
    ["full", "partial", "none", "none"]
  );
  assert.equal(choiceCoverage(first.history, "all"), "partial");

  const asked = serve(all);
  const second = await loadHistory(ME, "key", first.history);
  assert.equal(asked[0], all[2].signature);
  assert.deepEqual(second.history.transactions.map((t) => t.signature), all.map((t) => t.signature));
  assert.deepEqual([second.stopped, second.history.complete], [null, true]);
  assert.equal(keep(second.history, first.history), true);
  assert.equal(keep(first.history, second.history), false);
});

test("cancelling keeps what arrived", async () => {
  const controller = new AbortController();
  serve(years());
  const { history, stopped } = await loadHistory(ME, "key", null, (p) => p.currentPage === 2 && controller.abort(), controller.signal);
  assert.deepEqual([history.transactions.length, history.complete, stopped], [2, false, "Loading was cancelled."]);
});

test("a repeated page keeps unique transactions and never marks the history complete", async () => {
  const first = tx("2025-12-31T23:59:59Z", 10);
  const second = tx("2026-01-01T00:00:01Z", 20);
  globalThis.fetch = async () => Response.json([first, first, second]);
  const { history, stopped } = await loadHistory(ME, "fake", null);
  assert.match(stopped!, /repeated a page/);
  assert.equal(history.transactions.length, 2);
  assert.equal(choiceCoverage(history, 2025), "partial");
  assert.equal(choiceCoverage(history, 2026), "partial");
});

test("a repeated fee page marks the fees missing even when ordinary history is complete", async () => {
  const one = tx("2025-06-01T12:00:00Z", 10);
  let read = false;
  globalThis.fetch = async (_, init) => {
    if (init?.method === "POST") return Response.json({ result: [{ signature: "one", err: null }] });
    if (read) return Response.json([]);
    read = true;
    return Response.json([one]);
  };
  const { history } = await loadHistory(ME, "fake", null);
  assert.deepEqual([history.complete, history.missingFailedFees], [true, true]);
});

test("another wallet's part-loaded history is never carried on", async () => {
  serve([tx("2025-03-01T00:00:00Z", 1)]);
  const other: WalletHistory = { wallet: "someone", transactions: years(), complete: false, missingFailedFees: true };
  assert.equal((await loadHistory(ME, "key", other)).history.transactions.length, 1);
});

test("the file name has the year and says when it is incomplete", () => {
  const name = (choice: number | "all", incomplete = false) => csvFileName({ choice, incomplete, now, notes: [] });
  assert.equal(name(2025), "lanatax-2025.csv");
  assert.equal(name(2025, true), "lanatax-2025-INCOMPLETE.csv");
  assert.equal(name(2026), "lanatax-2026-to-2026-12-27.csv");
  assert.equal(name("all"), "lanatax-all-years-to-2026-12-27.csv");
  assert.match(generateCsv([], ["INCOMPLETE: stopped"]), /\n# INCOMPLETE: stopped\n/);
});

test("the years on offer move on by themselves, in UTC", () => {
  assert.deepEqual(pickerYears(now), { recent: [2026, 2025, 2024, 2023], earlier: [2022, 2021, 2020] });
  assert.equal(defaultTaxYear(new Date("2026-12-31T23:59:59Z")), 2025);
  assert.equal(defaultTaxYear(new Date("2027-01-01T00:00:00Z")), 2026);
  assert.equal(readChoice(saveChoice("all", now), now), "all");
  assert.equal(readChoice(saveChoice(2023, now), new Date("2027-01-02T00:00:00Z")), 2026);
  assert.equal(readChoice("junk", now), 2025);
});
