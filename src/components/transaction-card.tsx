"use client";

import { Badge } from "@/components/ui/badge";
import { Copy, ExternalLink } from "lucide-react";
import { formatDate, formatAmount, copyToClipboard } from "@/lib/utils";
import { TX_TYPE_COLORS, SOLSCAN_BASE } from "@/lib/constants";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";
import { toast } from "sonner";

interface TransactionCardProps {
  tx: HeliusTransaction;
  /** What this transaction did to the wallet. */
  events: TaxEvent[];
}

export function TransactionCard({ tx, events }: TransactionCardProps) {
  const fee = events.find((e) => e.type === "FEE");
  const moved = events.filter((e) => e.type !== "FEE" && e.direction);
  const typeColor = TX_TYPE_COLORS[tx.type] || TX_TYPE_COLORS.UNKNOWN;

  return (
    <div className="glass-card rounded-xl p-[21px] transition-colors hover:bg-white/[0.03]">
      <div className="flex flex-wrap items-start justify-between gap-[8px]">
        {/* Left: type + description */}
        <div className="min-w-0 flex-1 space-y-[8px]">
          <div className="flex flex-wrap items-center gap-[8px]">
            <Badge
              className="rounded-md border-0 px-2 py-0.5 text-sm font-medium"
              style={{
                backgroundColor: `${typeColor}20`,
                color: typeColor,
              }}
            >
              {tx.type}
            </Badge>
            <span className="text-sm text-white/90">
              {formatDate(tx.timestamp)}
            </span>
          </div>

          {tx.description && (
            <p className="truncate text-sm text-white/90">
              {tx.description}
            </p>
          )}

          {/* What came in and went out */}
          <div className="flex flex-wrap gap-[8px]">
            {moved.map((e, i) => (
              <span
                key={i}
                title={e.assetAddress || undefined}
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-sm ${
                  e.direction === "In"
                    ? "bg-[#06B6D4]/10 text-[#06B6D4]"
                    : "bg-red-500/10 text-red-400"
                }`}
              >
                {e.direction === "In" ? "+" : "-"}
                {formatAmount(e.amount)} {e.asset}
                {e.type.startsWith("RENT") && " (account deposit)"}
              </span>
            ))}
            {moved.length === 0 && (
              <span className="text-sm text-white/90">
                No change to this wallet{fee && " apart from the fee"}
              </span>
            )}
          </div>
        </div>

        {/* Right: signature + links */}
        <div className="flex shrink-0 items-center gap-[8px]">
          <button
            onClick={() => {
              copyToClipboard(tx.signature);
              toast.success("Signature copied");
            }}
            className="rounded-md p-1.5 text-white transition-colors hover:bg-white/5 hover:text-white"
            title="Copy signature"
            aria-label="Copy transaction signature"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <a
            href={`${SOLSCAN_BASE}/tx/${tx.signature}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md p-1.5 text-white transition-colors hover:bg-white/5 hover:text-white"
            title="View on Solscan"
            aria-label="View transaction on Solscan"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Fee */}
      {fee && (
        <div className="mt-[8px] text-sm text-white">
          Fee: {formatAmount(fee.amount)} SOL
        </div>
      )}
    </div>
  );
}
