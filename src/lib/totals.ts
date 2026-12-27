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
  let paid = 0, received = 0, trades = 0, unpriced = 0, noValue = 0;
  for (const e of events) {
    paid += micros(e.purchaseCostUsd);
    received += micros(e.proceedsUsd);
    if (e.unpriced) unpriced++;
    else if (e.purchaseCostUsd != null || e.proceedsUsd != null) trades++;
    else if (e.valueUsd == null && e.type !== "NO_CHANGE") noValue++;
  }
  return { paid: paid / 1e6, received: received / 1e6, trades, unpriced, noValue };
}
