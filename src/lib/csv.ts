import Papa from "papaparse";
import type { TaxEvent } from "./types";
import { cleanText } from "./utils";

function header(note?: string): string {
  return [
    "# LanaTax Export - FOR INFORMATIONAL PURPOSES ONLY",
    "# This is NOT tax advice. Consult a qualified tax professional.",
    "# Generated: " + new Date().toISOString(),
    "# All dates and times are UTC.",
    "# Network fees are separate FEE rows, listed only when this wallet paid them.",
    ...(note ? [`# ${note}`] : []),
    "",
    "",
  ].join("\n");
}

export function generateCsv(events: TaxEvent[], note?: string): string {
  const usd = (value: number | null) => (value != null ? value.toFixed(2) : "N/A");
  const rows = events.map((e) => ({
    "Date (UTC)": e.date.toISOString().slice(0, 19).replace("T", " "),
    Type: e.type,
    Direction: e.direction,
    Asset: e.asset,
    "Asset Address": e.assetAddress,
    Amount: e.amount,
    "Cost Basis (USD)": usd(e.costBasisUsd),
    "Proceeds (USD)": usd(e.proceedsUsd),
    "Value (USD)": usd(e.valueUsd),
    "Transaction ID": e.txSignature,
    Description: cleanText(e.description),
    Flag: e.flag,
  }));

  // Token names come from strangers, so never let one run as a formula. The
  // built-in pattern misses text with a line break in it, this one does not.
  const csv = Papa.unparse(rows, { escapeFormulae: /^\s*[=+\-@\t\r\n＝＋－＠]/ });
  return header(note) + csv;
}

export function downloadCsv(events: TaxEvent[], note?: string): void {
  const csv = generateCsv(events, note);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `lanatax-export-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
