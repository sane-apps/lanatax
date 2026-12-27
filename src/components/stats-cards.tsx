"use client";

import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowDownUp, Coins, Hash, Layers } from "lucide-react";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";

interface StatsCardsProps {
  transactions: HeliusTransaction[];
  events: TaxEvent[];
}

export function StatsCards({ transactions, events }: StatsCardsProps) {
  const stats = useMemo(() => computeStats(transactions, events), [transactions, events]);

  const cards = [
    {
      label: "Total Transactions",
      value: transactions.length.toLocaleString(),
      icon: Hash,
      color: "#06B6D4",
    },
    {
      label: "Fees You Paid",
      value: `${stats.totalFees.toLocaleString("en-US", { maximumFractionDigits: 9 })} SOL`,
      icon: Coins,
      color: "#06B6D4",
    },
    {
      label: "Different Tokens",
      value: stats.uniqueTokens.toLocaleString(),
      icon: Layers,
      color: "#9945FF",
    },
    {
      label: "Transaction Types",
      value: stats.types.toLocaleString(),
      icon: ArrowDownUp,
      color: "#FFD700",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-[13px] lg:grid-cols-4">
      {cards.map((card) => (
        <Card
          key={card.label}
          className="glass-card animate-fade-in border-0 rounded-xl py-0"
        >
          <CardContent className="p-[21px]">
            <div className="mb-[13px] flex items-center gap-[8px]">
              <card.icon
                className="h-4 w-4"
                style={{ color: card.color }}
              />
              <span className="text-sm text-white/90 sm:text-sm">
                {card.label}
              </span>
            </div>
            <p className="text-xl font-bold text-white sm:text-2xl">
              {card.value}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function computeStats(transactions: HeliusTransaction[], events: TaxEvent[]) {
  return {
    totalFees: events.reduce((sum, e) => (e.type === "FEE" ? sum + Number(e.amount) : sum), 0),
    uniqueTokens: new Set(events.map((e) => e.assetAddress).filter(Boolean)).size,
    types: new Set(transactions.map((tx) => tx.type)).size,
  };
}
