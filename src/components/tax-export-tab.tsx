"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, Heart, X } from "lucide-react";
import { useSavedString } from "@/hooks/use-local-storage";
import { exportNotice } from "@/lib/export-notice";
import { usdAmount } from "@/lib/totals";
import { type CsvFile, csvFileName, downloadCsv } from "@/lib/csv";
import { TAX_TYPE_LABELS } from "@/lib/constants";
import { formatAmount, formatDateShort } from "@/lib/utils";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";

interface TaxExportTabProps {
  transactions: HeliusTransaction[];
  events: TaxEvent[];
  file: CsvFile;
  ready: boolean;
}

export function TaxExportTab({
  transactions,
  events,
  file,
  ready,
}: TaxExportTabProps) {
  const notice = exportNotice(file.now);
  const [dismissed, dismiss] = useSavedString("lanatax_export_notice");
  const preview = useMemo(() => events.filter((e) => !e.flag).slice(0, 10), [events]);

  const typeSummary = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of events) {
      map[e.type] = (map[e.type] || 0) + 1;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [events]);

  return (
    <div className="space-y-[21px]">
      {notice && notice !== dismissed && (
        <aside className="flex items-center gap-2 rounded-lg bg-cyan-400/10 pl-3 text-sm text-white">
          <p className="flex-1 py-2">{notice}</p>
          <button
            type="button"
            aria-label="Dismiss export notice"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-white/10"
            onClick={() => dismiss(notice)}
          >
            <X aria-hidden className="size-4" />
          </button>
        </aside>
      )}
      {/* Summary */}
      <Card className="glass-card animate-fade-in gap-0 border-0 rounded-xl py-0">
        <CardHeader className="pb-[13px] px-[21px] pt-[21px]">
          <CardTitle className="text-sm font-medium text-white/90">
            Tax Event Summary
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-[21px] px-[21px] pb-[21px]">
          <div className="grid grid-cols-2 gap-[13px] sm:grid-cols-3 lg:grid-cols-4">
            {typeSummary.map(([type, count]) => (
              <div key={type} className="rounded-lg bg-white/5 p-[13px]">
                <div className="text-sm text-white/90">
                  {TAX_TYPE_LABELS[type] || type}
                </div>
                <div className="mt-[8px] text-lg font-semibold text-white">
                  {count.toLocaleString()}
                </div>
              </div>
            ))}
          </div>

          <div className="text-sm text-white/90">
            {events.length.toLocaleString()} rows from{" "}
            {transactions.length.toLocaleString()} transactions
            {events.length > 0 && (
              <>
                {" "}
                &middot; {formatDateShort(transactions[transactions.length - 1].timestamp)}{" "}
                to {formatDateShort(transactions[0].timestamp)}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Preview table */}
      <Card className="glass-card animate-fade-in gap-0 border-0 rounded-xl py-0">
        <CardHeader className="pb-[13px] px-[21px] pt-[21px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium text-white/90">
              CSV Preview
            </CardTitle>
            <Badge className="border-0 bg-white/5 text-sm text-white/90">
              Koinly-compatible format
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="px-[21px] pb-[21px]">
          <ul className="divide-y divide-white/10 text-sm text-white sm:hidden">
            {preview.map((e, i) => (
              <li key={i} className="space-y-1 py-2">
                <div className="flex flex-wrap justify-between gap-1">
                  <span>{TAX_TYPE_LABELS[e.type] || e.type}</span>
                  <span className="text-white/90">{formatDateShort(e.date.getTime() / 1000)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-1 [overflow-wrap:anywhere]">
                  <span className="font-mono">{e.direction === "Out" && "-"}{formatAmount(e.amount)} {e.asset}</span>
                  <span>{mobileAmount(e)}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/5 text-left text-white/90">
                  <th className="pb-[8px] pr-[21px]">Date</th>
                  <th className="pb-[8px] pr-[21px]">Type</th>
                  <th className="pb-[8px] pr-[21px]">Asset</th>
                  <th className="pb-[8px] pr-[21px] text-right">Amount</th>
                  <th className="hidden pb-[8px] pr-[21px] text-right sm:table-cell" title="What you paid for the units bought in this row. Not matched to later sales.">
                    Purchase Cost
                    <span className="ml-1 cursor-help text-[#06B6D4]">&#9432;</span>
                  </th>
                  <th className="hidden pb-[8px] pr-[21px] text-right sm:table-cell" title="What you received for the units sold in this row">
                    Proceeds
                    <span className="ml-1 cursor-help text-[#06B6D4]">&#9432;</span>
                  </th>
                  <th className="hidden pb-[8px] text-right sm:table-cell" title="Estimated value at that day's SOL close (UTC). In a trade, a token without a price takes the value of what it was traded for.">
                    Value
                    <span className="ml-1 cursor-help text-[#06B6D4]">&#9432;</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {preview.map((e, i) => (
                  <tr
                    key={i}
                    className="border-b border-white/[0.03] text-white/90"
                  >
                    <td className="py-[8px] pr-[21px] whitespace-nowrap">
                      {formatDateShort(e.date.getTime() / 1000)}
                    </td>
                    <td className="py-[8px] pr-[21px]">
                      <Badge className="border-0 bg-white/5 text-sm text-white">
                        {TAX_TYPE_LABELS[e.type] || e.type}
                      </Badge>
                    </td>
                    <td className="py-[8px] pr-[21px] text-white">{e.asset}</td>
                    <td className="py-[8px] pr-[21px] text-right font-mono text-white">
                      {e.direction === "Out" && "-"}
                      {formatAmount(e.amount)}
                    </td>
                    <td className="hidden py-[8px] pr-[21px] text-right font-mono text-white/90 sm:table-cell">
                      {tradeAmount(e, "purchase")}
                    </td>
                    <td className="hidden py-[8px] pr-[21px] text-right font-mono text-white/90 sm:table-cell">
                      {tradeAmount(e, "sale")}
                    </td>
                    <td className="hidden py-[8px] text-right font-mono text-white/90 sm:table-cell">
                      {e.valueUsd != null ? `$${usdAmount(e.valueUsd)}` : "N/A"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {events.length > preview.length && (
            <p className="mt-[13px] text-sm text-white">
              Showing {preview.length} of {events.length.toLocaleString()} rows. All of them are in the CSV.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Download button — always available */}
      <Button
        onClick={() => downloadCsv(events, file)}
        disabled={events.length === 0 || !ready}
        className="h-auto min-h-[55px] w-full gap-[8px] whitespace-normal bg-gradient-to-r from-[#0E7490] via-[#0891B2] to-[#5CE8FF] text-base font-semibold text-white hover:opacity-90 disabled:opacity-40"
      >
        <Download className="h-4.5 w-4.5" />
        Download {file.incomplete && "incomplete "}CSV ({events.length.toLocaleString()} rows)
      </Button>
      <p className="text-center text-sm text-white/90 [overflow-wrap:anywhere]">
        {csvFileName(file)}
        {file.choice !== "all" && ". For one file with everything, pick All years above."}
      </p>

      {/* Post-download support prompt */}
      <div className="flex items-center justify-center gap-[8px] rounded-xl bg-white/[0.03] py-[13px] text-sm text-white">
        <Heart className="h-4 w-4 text-[#ea4aaa]" />
        LanaTax is free forever.{" "}
        <a
          href="https://github.com/sponsors/MrSaneApps"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#06B6D4] hover:underline"
        >
          Support the developer
        </a>
        {" "}if it saved you time.
      </div>
    </div>
  );
}

function tradeAmount(event: TaxEvent, column: "purchase" | "sale") {
  const amount = column === "purchase" ? event.purchaseCostUsd : event.proceedsUsd;
  if (amount != null) return `$${usdAmount(amount)}`;
  if (!event.unpriced) return "—";
  const sale = event.direction === "Out" || event.type === "SALE_PROCEEDS" || event.type === "NFT_SALE";
  return sale === (column === "sale") ? "N/A" : "—";
}

function mobileAmount(event: TaxEvent) {
  const cost = tradeAmount(event, "purchase");
  if (cost !== "—") return `Purchase Cost ${cost}`;
  const proceeds = tradeAmount(event, "sale");
  if (proceeds !== "—") return `Proceeds ${proceeds}`;
  return event.valueUsd == null ? "Value N/A" : `Value $${usdAmount(event.valueUsd)}`;
}
