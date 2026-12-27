"use client";

import { memo } from "react";
import { ChevronRight, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { SOLSCAN_BASE, TAX_TYPE_LABELS } from "@/lib/constants";
import { readableType } from "@/lib/tax-mapper";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";
import { copyToClipboard, formatAddress, formatAmount, formatDate, formatDateShort } from "@/lib/utils";

interface TransactionRowProps {
  tx: HeliusTransaction;
  /** What this transaction did to the wallet. */
  events: TaxEvent[];
  color: string;
  open: boolean;
  onToggle: (signature: string) => void;
}

// Enough for both sides of a swap
const SHOWN = 2;

export const TransactionRow = memo(function TransactionRow({
  tx,
  events,
  color,
  open,
  onToggle,
}: TransactionRowProps) {
  const fee = events.find((e) => e.type === "FEE");
  const moved = events.filter((e) => e.type !== "FEE" && e.direction);
  const flags = [...new Set(events.map((e) => e.flag).filter(Boolean))];
  const detailId = `tx-${tx.signature}`;

  return (
    <>
      <div className="flex items-center hover:bg-white/[0.04]">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? detailId : undefined}
          onClick={() => onToggle(tx.signature)}
          className="grid min-h-12 min-w-0 flex-1 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-[8px] py-[8px] pl-[8px] text-left text-sm text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white sm:grid-cols-[auto_6.5rem_minmax(0,13rem)_minmax(0,1fr)_8.5rem] sm:gap-x-[13px] sm:pl-[13px]"
        >
          <ChevronRight
            aria-hidden
            className={`h-4 w-4 shrink-0 text-white/70 transition-transform ${open ? "rotate-90" : ""}`}
          />
          <span className="order-3 whitespace-nowrap text-white/80 sm:order-none">
            {formatDateShort(tx.timestamp)}
          </span>
          <span className="flex min-w-0 items-center gap-[8px] sm:order-none">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            <span className="truncate font-medium">{readableType(tx.type)}</span>
          </span>
          <span className="order-4 col-start-2 flex min-w-0 flex-wrap gap-x-[13px] sm:order-none sm:col-start-auto sm:flex-nowrap">
            {moved.slice(0, SHOWN).map((e, i) => (
              <Change key={i} event={e} />
            ))}
            {moved.length > SHOWN && (
              <span className="whitespace-nowrap text-white/80">+{moved.length - SHOWN} more</span>
            )}
            {moved.length === 0 && <span className="text-white/70">No change</span>}
          </span>
          <span className="order-5 text-right whitespace-nowrap text-white/70 sm:order-none">
            {fee ? (
              <>
                <span className="sr-only sm:not-sr-only">Fee </span>
                {formatAmount(fee.amount)}
                <span className="max-sm:hidden"> SOL</span>
                <span className="sm:hidden"> fee</span>
              </>
            ) : (
              <span className="sr-only">No fee</span>
            )}
          </span>
        </button>
        <a
          href={`${SOLSCAN_BASE}/tx/${tx.signature}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open this transaction on Solscan"
          title="Open on Solscan"
          className="flex h-11 w-11 shrink-0 items-center justify-center text-white/80 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
      </div>

      {open && (
        <div id={detailId} className="space-y-[8px] bg-white/[0.03] px-[21px] py-[13px] text-sm text-white/90 sm:pl-[42px]">
          <p>{formatDate(tx.timestamp)}</p>
          {tx.description && <p className="break-words">{shortenAddresses(tx.description)}</p>}
          <ul className="space-y-[5px]">
            {events
              .filter((e) => e.direction)
              .map((e, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-[8px]">
                  <span>{TAX_TYPE_LABELS[e.type] ?? e.type}:</span>
                  <Change event={e} full />
                  {e.assetAddress && <CopyText text={e.assetAddress} what="token address" />}
                  {e.flag && <span className="text-amber-300">{e.flag}</span>}
                </li>
              ))}
          </ul>
          {!events.some((e) => e.direction) && flags.length > 0 && <p className="text-amber-300">{flags.join(", ")}</p>}
          <p className="flex flex-wrap items-center gap-x-[8px]">
            Transaction ID: <CopyText text={tx.signature} what="transaction ID" />
          </p>
        </div>
      )}
    </>
  );
});

function Change({ event, full }: { event: TaxEvent; full?: boolean }) {
  const incoming = event.direction === "In";
  return (
    <span
      className={`min-w-0 ${full ? "break-all" : "truncate"} ${incoming ? "text-[#5CE8FF]" : "text-[#FF9B9B]"}`}
      title={full ? undefined : `${event.amount} ${event.asset}`}
    >
      {incoming ? "+" : "−"}
      {full ? event.amount : formatAmount(event.amount)} {event.asset}
      {!full && event.type.startsWith("RENT") && " deposit"}
    </span>
  );
}

function CopyText({ text, what }: { text: string; what: string }) {
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyToClipboard(text)) toast.success(`Copied the ${what}`);
        else toast.error("Your browser did not allow copying");
      }}
      title={text}
      aria-label={`Copy the ${what} ${formatAddress(text)}`}
      className="inline-flex min-h-8 cursor-pointer items-center gap-[5px] rounded font-mono text-white hover:underline focus-visible:outline-2 focus-visible:outline-white"
    >
      {formatAddress(text)}
      <Copy className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}

function shortenAddresses(text: string): string {
  return text.replace(/[1-9A-HJ-NP-Za-km-z]{32,}/g, (address) => formatAddress(address));
}
