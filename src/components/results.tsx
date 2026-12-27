"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs } from "radix-ui";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Disclaimer } from "@/components/disclaimer";
import { EmptyState } from "@/components/empty-state";
import { StatsCards } from "@/components/stats-cards";
import { TxTabs } from "@/components/tx-tabs";
import { UsdTotals } from "@/components/usd-totals";
import { choiceCoverage, reachedBackTo, transactionsIn, yearTabs } from "@/lib/history";
import { loadSOLPrices, type PriceMap } from "@/lib/prices";
import { mapTransactionsToTaxEvents } from "@/lib/tax-mapper";
import { sumTrades } from "@/lib/totals";
import { loadTokenNames } from "@/lib/tokens";
import type { TokenInfo, WalletHistory } from "@/lib/types";
import { formatAddress, formatDateShort, isValidHeliusKey } from "@/lib/utils";
import { choiceLabel, type YearChoice } from "@/lib/years";

interface ResultsProps {
  history: WalletHistory;
  apiKey: string;
  choice: YearChoice;
  now: Date;
  loading: boolean;
  onChoiceChange: (choice: YearChoice) => void;
  onLoadRest: () => void;
}

const NO_PRICES: PriceMap = new Map();

export function Results({ history, apiKey, choice, now, loading, onChoiceChange, onLoadRest }: ResultsProps) {
  const [tokenMap, setTokenMap] = useState<Map<string, TokenInfo>>(new Map());
  // Undefined while loading, null when it failed
  const [prices, setPrices] = useState<PriceMap | null | undefined>(undefined);
  const [view, setView] = useState("overview");

  useEffect(() => {
    loadSOLPrices().then(setPrices);
  }, []);

  const transactions = useMemo(() => transactionsIn(history, choice), [history, choice]);
  const events = useMemo(
    () =>
      mapTransactionsToTaxEvents(
        transactions,
        history.wallet,
        tokenMap,
        prices ?? NO_PRICES,
        history.transactions
      ),
    [transactions, history, tokenMap, prices]
  );

  // Look up the names of tokens that have none yet
  const askedFor = useRef(new Set<string>());
  useEffect(() => {
    if (!isValidHeliusKey(apiKey)) return;
    const missing = [...new Set(events.map((e) => e.assetAddress))].filter(
      (mint) => mint && !askedFor.current.has(mint)
    );
    if (missing.length === 0) return;
    missing.forEach((mint) => askedFor.current.add(mint));
    loadTokenNames(missing, apiKey).then((names) => {
      if (names.size > 0) setTokenMap((prev) => new Map([...prev, ...names]));
    });
  }, [events, apiKey]);

  const tabs = useMemo(() => yearTabs(history, choice, now), [history, choice, now]);
  const coverage = choiceCoverage(history, choice);
  const reached = reachedBackTo(history);
  const label = choiceLabel(choice, now);
  const totals = useMemo(() => sumTrades(events), [events]);
  const historyIncomplete = coverage === "partial" || history.missingFailedFees;
  const incomplete =
    coverage === "partial" && reached != null
      ? `Loading stopped at ${formatDateShort(reached)}, so earlier transactions are missing.`
      : null;
  const notes = [
    incomplete && `INCOMPLETE: ${incomplete}`,
    !history.complete &&
      !incomplete &&
      "Earlier history is incomplete, so a refunded deposit can show as a transfer.",
    history.missingFailedFees && "INCOMPLETE: the fees of failed transactions could not be loaded.",
  ].filter((note): note is string => !!note);

  return (
    <section aria-label="Results" className="animate-fade-in pb-[34px]">
      <Tabs.Root
        value={String(choice)}
        onValueChange={(value) => onChoiceChange(value === "all" ? "all" : Number(value))}
        activationMode="manual"
      >
        <Tabs.List aria-label="Year" className="flex flex-wrap gap-[8px]">
          <YearTab
            value="all"
            label="All years"
            detail={`${history.transactions.length.toLocaleString()}${history.complete ? "" : ", incomplete"}`}
          />
          {tabs.map((t) => (
            <YearTab
              key={t.year}
              value={String(t.year)}
              label={choiceLabel(t.year, now)}
              detail={
                t.coverage === "none"
                  ? "not loaded"
                  : `${t.count.toLocaleString()}${t.coverage === "partial" ? ", incomplete" : ""}`
              }
            />
          ))}
        </Tabs.List>

        <p className="mt-[13px] mb-[21px] text-sm text-white/90">
          Wallet <span title={history.wallet}>{formatAddress(history.wallet)}</span> &middot; dates are UTC
        </p>

        <Tabs.Content value={String(choice)} className="space-y-[21px] outline-none">
          {incomplete && (
            <Warning action="Load the rest" disabled={loading} onAction={onLoadRest}>
              <strong>{label} is incomplete.</strong> {incomplete}
            </Warning>
          )}
          {!history.complete && coverage === "full" && (
            <Warning action="Load the rest" disabled={loading} onAction={onLoadRest}>
              Earlier history is incomplete. A refunded deposit can appear as a transfer, and fees
              from failed transactions are missing.
            </Warning>
          )}
          {history.complete && history.missingFailedFees && (
            <Warning>
              The fees of failed transactions could not be loaded, so they are missing here. Fetch
              again to add them.
            </Warning>
          )}

          {coverage === "none" ? (
            <Message title={`${label} is not loaded yet`}>
              {reached != null && <p>Loading stopped at {formatDateShort(reached)}.</p>}
              <LoadButton disabled={loading} onClick={onLoadRest}>
                Load the rest
              </LoadButton>
            </Message>
          ) : transactions.length > 0 ? (
            <>
              <StatsCards transactions={transactions} events={events} />
              {prices !== undefined && (
                <UsdTotals totals={totals} historyIncomplete={historyIncomplete} pricesMissing={prices === null} />
              )}
              <TxTabs
                transactions={transactions}
                events={events}
                view={view}
                onViewChange={setView}
                file={{ choice, notes, incomplete: historyIncomplete || totals.unpriced > 0, now }}
                ready={prices !== undefined}
              />
              <Disclaimer />
            </>
          ) : choice === "all" ? (
            <EmptyState />
          ) : (
            <Message title={`No transactions in ${choice}`}>
              <p>
                {coverage === "partial"
                  ? "None so far. The rest of this year is not loaded yet."
                  : `This wallet did nothing between Jan 1 and Dec 31, ${choice} (UTC). Pick another year above.`}
              </p>
            </Message>
          )}
        </Tabs.Content>
      </Tabs.Root>
    </section>
  );
}

function YearTab({ value, label, detail }: { value: string; label: string; detail: string }) {
  return (
    <Tabs.Trigger
      value={value}
      className="min-h-11 cursor-pointer rounded-lg bg-white/5 px-[13px] text-sm font-medium text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white data-[state=active]:bg-[#0E7490] data-[state=active]:ring-2 data-[state=active]:ring-[#5CE8FF] data-[state=active]:ring-inset"
    >
      {label} <span className="font-normal">({detail})</span>
    </Tabs.Trigger>
  );
}

function Warning({
  children,
  action,
  disabled,
  onAction,
}: {
  children: React.ReactNode;
  action?: string;
  disabled?: boolean;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col gap-[13px] rounded-xl border border-amber-300/30 bg-amber-400/10 px-[21px] py-[13px] sm:flex-row sm:items-center">
      <TriangleAlert className="h-5 w-5 shrink-0 text-amber-300 max-sm:hidden" aria-hidden />
      <p className="flex-1 text-sm text-white">{children}</p>
      {action && (
        <LoadButton disabled={disabled} onClick={onAction}>
          {action}
        </LoadButton>
      )}
    </div>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-[13px] rounded-xl bg-white/5 px-[21px] py-[55px] text-center text-sm text-white/90">
      <p className="text-lg font-medium text-white">{title}</p>
      {children}
    </div>
  );
}

function LoadButton(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      {...props}
      className="h-11 shrink-0 bg-[#0E7490] px-[21px] text-sm font-semibold text-white hover:bg-[#0891B2]"
    />
  );
}
