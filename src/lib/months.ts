import { monthKey } from "./utils";

/**
 * Transactions per calendar month in UTC, the clock that decides the tax year.
 * Covers whole years, so a quiet month shows as zero, and stops at this month.
 */
export function monthlyCounts(
  transactions: { timestamp: number }[],
  now: Date
): { month: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const tx of transactions) {
    const key = monthKey(tx.timestamp);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size === 0) return [];

  const keys = [...counts.keys()].sort();
  const lastYear = Number(keys[keys.length - 1].slice(0, 4));
  const thisMonth = now.toISOString().slice(0, 7);
  const months: { month: string; count: number }[] = [];
  for (let y = Number(keys[0].slice(0, 4)); y <= lastYear; y++) {
    for (let m = 1; m <= 12; m++) {
      const month = `${y}-${String(m).padStart(2, "0")}`;
      if (month > thisMonth && !counts.has(month)) continue;
      months.push({ month, count: counts.get(month) ?? 0 });
    }
  }
  return months;
}
