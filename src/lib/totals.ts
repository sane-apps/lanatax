import type { TaxEvent } from "./types";

// Keep sub-dollar fees and purchases to six places. Add exactly the amounts
// written to the CSV so adding its columns gives the same totals as the page.
export function usdAmount(value: number): string {
  if (value >= 1) return (Math.round((value + 1e-9) * 100) / 100).toFixed(2);
  return value.toFixed(6).replace(/0{1,4}$/, "");
}

function micros(value: number | null): number {
  return value == null ? 0 : Math.round(Number(usdAmount(value)) * 1e6);
}

/** Dollar totals of the buy and sell rows, and how many rows they leave out. */
export function sumTrades(events: TaxEvent[]) {
  let paid = 0, received = 0, noValue = 0;
  const priced = { paid: 0, received: 0 };
  const missing = { paid: 0, received: 0 };
  for (const e of events) {
    paid += micros(e.purchaseCostUsd);
    received += micros(e.proceedsUsd);
    if (e.unpriced) missing[e.unpriced]++;
    else if (e.purchaseCostUsd != null) priced.paid++;
    else if (e.proceedsUsd != null) priced.received++;
    else if (e.valueUsd == null && e.type !== "NO_CHANGE") noValue++;
  }
  const unpriced = missing.paid + missing.received;
  return { paid: paid / 1e6, received: received / 1e6, priced, missing, unpriced, noValue };
}

/** One total as shown. Zero is only ever a real zero, never a missing price or an unread row. */
export function totalText(
  totals: ReturnType<typeof sumTrades>,
  column: "paid" | "received",
  historyIncomplete: boolean
): string {
  if (totals.priced[column] === 0 && (totals.missing[column] > 0 || historyIncomplete)) return "N/A";
  return totals[column].toLocaleString("en-US", { style: "currency", currency: "USD" });
}
