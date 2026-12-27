import Papa from "papaparse";
import type { TaxEvent } from "./types";
import { cleanText } from "./utils";
import { sumTrades } from "./totals";
import { choiceLabel, type YearChoice } from "./years";

/** Cents, with more digits under a dollar so that many small fees still add up. */
function usd(value: number | null): string {
  if (value == null) return "N/A";
  if (value >= 1) return (Math.round((value + 1e-9) * 100) / 100).toFixed(2);
  return value.toFixed(6).replace(/0{1,4}$/, "");
}

function header(events: TaxEvent[], notes: string[]): string {
  const { unpriced, noValue } = sumTrades(events);
  return [
    "# LanaTax Export - FOR INFORMATIONAL PURPOSES ONLY",
    "# This is NOT tax advice. Consult a qualified tax professional.",
    "# Generated: " + new Date().toISOString(),
    "# All dates and times are UTC.",
    "# Network fees are separate FEE rows, listed only when this wallet paid them.",
    "# USD amounts are estimates. SOL is priced at its daily close: the last trades before midnight UTC on the day of the row.",
    "# Dollar stablecoins count as $1. A token traded for SOL or a stablecoin takes its value from that. N/A means no price.",
    "# Purchase Cost is what was paid for the units bought in that row. It is NOT the cost basis of a sale.",
    "# LanaTax does not match sales to earlier purchases. Each sale still needs the cost of the units sold - including units bought in an earlier year or received by transfer - from your own records or tax software.",
    ...(unpriced > 0
      ? [`# INCOMPLETE TOTALS: ${unpriced} buy or sell ${unpriced === 1 ? "row has" : "rows have"} no price (N/A). Adding up Purchase Cost or Proceeds leaves them out.`]
      : []),
    ...(noValue > 0
      ? [`# ${noValue} other ${noValue === 1 ? "row has" : "rows have"} no Value because LanaTax has no price for the token or the day.`]
      : []),
    ...notes.map((note) => `# ${note}`),
    "",
    "",
  ].join("\n");
}

export function generateCsv(events: TaxEvent[], notes: string[] = []): string {
  const rows = events.map((e) => ({
    "Date (UTC)": e.date.toISOString().slice(0, 19).replace("T", " "),
    Type: e.type,
    Direction: e.direction,
    Asset: e.asset,
    "Asset Address": e.assetAddress,
    Amount: e.amount,
    "Purchase Cost (USD)": usd(e.purchaseCostUsd),
    "Proceeds (USD)": usd(e.proceedsUsd),
    "Value (USD)": usd(e.valueUsd),
    "Transaction ID": e.txSignature,
    Description: cleanText(e.description),
    Flag: e.flag,
  }));

  // Token names come from strangers, so never let one run as a formula. The
  // built-in pattern misses text with a line break in it, this one does not.
  const csv = Papa.unparse(rows, { escapeFormulae: /^\s*[=+\-@\t\r\n＝＋－＠]/ });
  return header(events, notes) + csv;
}

/** What a file covers. It goes into its name and its first lines. */
export interface CsvFile {
  choice: YearChoice;
  notes: string[];
  incomplete: boolean;
  now: Date;
}

export function csvFileName({ choice, incomplete, now }: CsvFile): string {
  const today = now.toISOString().slice(0, 10);
  const running = choice === "all" || choice === now.getUTCFullYear();
  const period = `${choice === "all" ? "all-years" : choice}${running ? `-to-${today}` : ""}`;
  return `lanatax-${period}${incomplete ? "-INCOMPLETE" : ""}.csv`;
}

export function downloadCsv(events: TaxEvent[], file: CsvFile): void {
  const period = `Period: ${choiceLabel(file.choice, file.now)} (UTC)`;
  const blob = new Blob([generateCsv(events, [period, ...file.notes])], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = csvFileName(file);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
