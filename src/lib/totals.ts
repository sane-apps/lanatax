import type { TaxEvent } from "./types";

/** Dollar totals of the buy and sell rows, and how many rows they leave out. */
export function sumTrades(events: TaxEvent[]) {
  const total = { paid: 0, received: 0, trades: 0, unpriced: 0, noValue: 0 };
  for (const e of events) {
    total.paid += e.purchaseCostUsd ?? 0;
    total.received += e.proceedsUsd ?? 0;
    if (e.unpriced) total.unpriced++;
    else if (e.purchaseCostUsd != null || e.proceedsUsd != null) total.trades++;
    else if (e.valueUsd == null && e.type !== "NO_CHANGE") total.noValue++;
  }
  return total;
}
