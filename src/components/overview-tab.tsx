"use client";

import { useMemo } from "react";
import {
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GROUP_KEYS, GROUPS, groupOf } from "@/lib/groups";
import { monthlyCounts } from "@/lib/months";
import { readableType } from "@/lib/tax-mapper";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";

interface OverviewTabProps {
  transactions: HeliusTransaction[];
  events: TaxEvent[];
}

export function OverviewTab({ transactions, events }: OverviewTabProps) {
  const typeData = useMemo(() => {
    const byTx = new Map<string, TaxEvent[]>();
    for (const e of events) {
      const list = byTx.get(e.txSignature);
      if (list) list.push(e);
      else byTx.set(e.txSignature, [e]);
    }
    const groups = GROUP_KEYS.map((key) => ({
      name: GROUPS[key].label as string,
      color: GROUPS[key].color as string,
      value: 0,
      types: new Map<string, number>(),
    }));
    for (const tx of transactions) {
      const group = groups[GROUP_KEYS.indexOf(groupOf(tx, byTx.get(tx.signature) ?? []))];
      const type = readableType(tx.type);
      group.value++;
      group.types.set(type, (group.types.get(type) ?? 0) + 1);
    }
    return groups
      .filter((g) => g.value > 0)
      .map((g) => ({ ...g, types: [...g.types].sort((a, b) => b[1] - a[1]) }))
      .sort((a, b) => b.value - a.value);
  }, [transactions, events]);

  const volumeData = useMemo(() => monthlyCounts(transactions, new Date()), [transactions]);

  return (
    <div className="grid gap-[21px] lg:grid-cols-2">
      {/* Pie chart */}
      <Card className="glass-card animate-fade-in gap-0 border-0 rounded-xl py-0">
        <CardHeader className="pb-[8px] px-[21px] pt-[21px]">
          <CardTitle className="text-sm font-medium text-white/90">
            Transaction Types
          </CardTitle>
        </CardHeader>
        <CardContent className="px-[21px] pb-[21px]">
          <div className="flex flex-col items-center gap-[21px] sm:flex-row">
            <ResponsiveContainer width={180} height={180}>
              <PieChart>
                <Pie
                  data={typeData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                  dataKey="value"
                  stroke="none"
                >
                  {typeData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f0f14",
                    border: "1px solid rgba(255,255,255,0.1)",
                    borderRadius: "8px",
                    color: "#ffffff",
                    fontSize: "13px",
                  }}
                  itemStyle={{ color: "#ffffff" }}
                />
              </PieChart>
            </ResponsiveContainer>

            <ul className="w-full min-w-0 flex-1 space-y-[8px] text-sm">
              {typeData.map((d) => (
                <li key={d.name}>
                  <p className="flex items-center gap-[8px] font-medium text-white">
                    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}
                    <span className="ml-auto">{d.value.toLocaleString()}</span>
                  </p>
                  <p className="pl-[18px] text-white/80">
                    {d.types.slice(0, 3).map(([type, count]) => `${type} ${count.toLocaleString()}`).join(", ")}
                    {d.types.length > 3 && `, ${d.types.length - 3} more`}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      {/* Area chart */}
      <Card className="glass-card animate-fade-in gap-0 border-0 rounded-xl py-0">
        <CardHeader className="pb-[8px] px-[21px] pt-[21px]">
          <CardTitle className="text-sm font-medium text-white/90">
            Transaction Volume
          </CardTitle>
        </CardHeader>
        <CardContent className="px-[21px] pb-[21px]">
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={volumeData}>
              <defs>
                <linearGradient id="volumeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(255,255,255,0.05)"
              />
              <XAxis
                dataKey="month"
                tick={{ fill: "#ffffff", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#ffffff", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f0f14",
                  border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: "8px",
                  color: "#ffffff",
                  fontSize: "13px",
                }}
              />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#06B6D4"
                strokeWidth={2}
                fill="url(#volumeGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
