import { Card, CardContent } from "@/components/ui/card";
import type { sumTrades } from "@/lib/totals";

const usd = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });

interface UsdTotalsProps {
  totals: ReturnType<typeof sumTrades>;
  pricesMissing: boolean;
  historyIncomplete: boolean;
}

export function UsdTotals({ totals, pricesMissing, historyIncomplete }: UsdTotalsProps) {
  const { paid, received, trades, unpriced, noValue } = totals;
  const incomplete = unpriced > 0 || historyIncomplete;
  const total = (value: number) => (trades === 0 && incomplete ? "N/A" : usd(value));

  return (
    <Card className="glass-card animate-fade-in rounded-xl border-0 py-0">
      <CardContent className="space-y-[13px] p-[21px] text-sm text-white/90">
        <div className="grid gap-[13px] sm:grid-cols-2">
          {[
            ["Paid for purchases", total(paid)],
            ["Received from sales", total(received)],
          ].map(([label, value]) => (
            <div key={label}>
              <p>
                {label}
                {incomplete && <span className="font-semibold text-amber-300"> (incomplete)</span>}
              </p>
              <p className="mt-[5px] text-xl font-bold text-white">{value}</p>
            </div>
          ))}
        </div>
        {unpriced > 0 && (
          <p className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-[13px] py-[8px] text-white">
            {unpriced.toLocaleString()} buy or sell {unpriced === 1 ? "row has" : "rows have"} no price and{" "}
            {unpriced === 1 ? "shows" : "show"} N/A. These totals leave {unpriced === 1 ? "it" : "them"} out.
          </p>
        )}
        {noValue > 0 && (
          <p>
            {noValue.toLocaleString()} other {noValue === 1 ? "row has" : "rows have"} no USD value
            because the token or day has no price. The CSV shows N/A.
          </p>
        )}
        {pricesMissing && (
          <p className="text-amber-300">The SOL prices could not be loaded. Reload the page to try again.</p>
        )}
        <p>
          Estimates. SOL is priced at its daily close: the last trades before midnight UTC on the day of
          the transaction. Dollar stablecoins count as $1.
        </p>
        <p>
          A swap counts in both, as a sale of one token and a purchase of the other. The difference between
          these two is not your gain. LanaTax does not match sales to earlier
          purchases, so you still need the cost of the units you sold, including units bought in an
          earlier year or received by transfer.
        </p>
      </CardContent>
    </Card>
  );
}
