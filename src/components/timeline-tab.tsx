"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { TransactionRow } from "./transaction-row";
import { GROUP_KEYS, GROUPS, type Group, groupOf } from "@/lib/groups";
import { readableType } from "@/lib/tax-mapper";
import type { HeliusTransaction, TaxEvent } from "@/lib/types";

interface TimelineTabProps {
  transactions: HeliusTransaction[];
  events: TaxEvent[];
}

interface Item {
  tx: HeliusTransaction;
  events: TaxEvent[];
  group: Group;
  /** Every row of it is marked as spam, dust or without effect. */
  flagged: boolean;
}

export function TimelineTab({ transactions, events }: TimelineTabProps) {
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<Group | null>(null);
  const [type, setType] = useState("");
  const [showFlagged, setShowFlagged] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  const items = useMemo<Item[]>(() => {
    const byTx = new Map<string, TaxEvent[]>();
    for (const e of events) {
      const list = byTx.get(e.txSignature);
      if (list) list.push(e);
      else byTx.set(e.txSignature, [e]);
    }
    return transactions.map((tx) => {
      const own = byTx.get(tx.signature) ?? [];
      return { tx, events: own, group: groupOf(tx, own), flagged: own.every((e) => e.flag) };
    });
  }, [transactions, events]);

  const visible = useMemo(() => (showFlagged ? items : items.filter((i) => !i.flagged)), [items, showFlagged]);
  const flaggedCount = useMemo(() => items.filter((i) => i.flagged).length, [items]);

  const groups = useMemo(() => {
    const counts = countBy(visible, (i) => i.group);
    return GROUP_KEYS.filter((key) => counts.has(key)).map((key) => ({ key, count: counts.get(key)! }));
  }, [visible]);
  const inGroup = useMemo(() => (group ? visible.filter((i) => i.group === group) : visible), [visible, group]);
  const types = useMemo(
    () => [...countBy(inGroup, (i) => i.tx.type)].sort((a, b) => b[1] - a[1]),
    [inGroup]
  );
  // A type picked before the group changed may no longer be on offer.
  const activeType = types.some(([t]) => t === type) ? type : "";

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inGroup.filter(
      ({ tx, events: own }) =>
        (!activeType || tx.type === activeType) &&
        (!q ||
          tx.signature.toLowerCase().includes(q) ||
          tx.description?.toLowerCase().includes(q) ||
          readableType(tx.type).toLowerCase().includes(q) ||
          own.some((e) => e.asset.toLowerCase().includes(q) || e.assetAddress.toLowerCase().includes(q)))
    );
  }, [inGroup, activeType, search]);

  const toggle = useCallback((signature: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(signature)) next.add(signature);
      return next;
    });
  }, []);

  return (
    <div className="space-y-[13px]">
      <div className="flex flex-col gap-[8px] sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-3.5 left-3 h-4 w-4 text-[#06B6D4]" aria-hidden />
          <Input
            type="search"
            aria-label="Search transactions"
            placeholder="Search by token, type or transaction ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 border-white/8 bg-white/5 pl-9 text-white placeholder:text-white/80"
          />
        </div>
        <select
          aria-label="Exact type"
          value={activeType}
          onChange={(e) => setType(e.target.value)}
          className="h-11 min-w-0 rounded-md border border-white/8 bg-[#12121a] px-[13px] text-sm text-white focus-visible:outline-2 focus-visible:outline-white sm:max-w-64"
        >
          <option value="">Every type ({inGroup.length.toLocaleString()})</option>
          {types.map(([t, count]) => (
            <option key={t} value={t}>
              {readableType(t)} ({count.toLocaleString()})
            </option>
          ))}
        </select>
      </div>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-[8px]">
        <Chip active={!group} onClick={() => setGroup(null)}>
          All ({visible.length.toLocaleString()})
        </Chip>
        {groups.map(({ key, count }) => (
          <Chip key={key} active={group === key} onClick={() => setGroup(group === key ? null : key)}>
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: GROUPS[key].color }} />
            {GROUPS[key].label} ({count.toLocaleString()})
          </Chip>
        ))}
      </div>

      {flaggedCount > 0 && (
        <label className="flex cursor-pointer items-start gap-[8px] text-sm text-white">
          <input
            type="checkbox"
            checked={!showFlagged}
            onChange={(e) => setShowFlagged(!e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#06B6D4]"
          />
          <span>
            Hide {flaggedCount.toLocaleString()} possible spam, dust or no-effect transactions. They
            stay in the export, marked in the Flag column.
          </span>
        </label>
      )}

      <p className="text-sm text-white/90" aria-live="polite">
        {shown.length.toLocaleString()} {shown.length === 1 ? "transaction" : "transactions"}, newest first
      </p>

      {shown.length > 0 ? (
        <RowList items={shown} open={open} onToggle={toggle} />
      ) : (
        <p className="py-[55px] text-center text-white/90">
          {visible.length === 0
            ? "Everything here is hidden as possible spam, dust or no effect. Untick the box above to see it."
            : "No transactions match your filters."}
        </p>
      )}
    </div>
  );
}

/** Scrolls with the page and only draws the rows near the screen. */
function RowList({
  items,
  open,
  onToggle,
}: {
  items: Item[];
  open: ReadonlySet<string>;
  onToggle: (signature: string) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [top, setTop] = useState(0);

  // Things above the list can grow or shrink, which moves it.
  useEffect(() => {
    const measure = () => {
      if (listRef.current) setTop(listRef.current.getBoundingClientRect().top + window.scrollY);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  // TanStack Virtual returns function-heavy objects that React Compiler intentionally skips.
   
  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => 49,
    overscan: 12,
    scrollMargin: top,
    getItemKey: (index) => items[index].tx.signature,
  });

  return (
    <ul
      ref={listRef}
      className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0c0c13]"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((row) => {
        const { tx, events, group } = items[row.index];
        return (
          <li
            key={row.key}
            ref={virtualizer.measureElement}
            data-index={row.index}
            aria-setsize={items.length}
            aria-posinset={row.index + 1}
            className="absolute top-0 left-0 w-full border-b border-white/5"
            style={{ transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)` }}
          >
            <TransactionRow
              tx={tx}
              events={events}
              color={GROUPS[group].color}
              open={open.has(tx.signature)}
              onToggle={onToggle}
            />
          </li>
        );
      })}
    </ul>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-11 cursor-pointer items-center gap-[8px] rounded-lg px-[13px] text-sm text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-9 ${
        active ? "bg-white/20 ring-1 ring-white/40 ring-inset" : "bg-white/5 hover:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}

function countBy<T, K>(list: T[], key: (item: T) => K): Map<K, number> {
  const counts = new Map<K, number>();
  for (const item of list) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}
