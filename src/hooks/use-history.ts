"use client";

import { useCallback, useRef, useState } from "react";
import type { FetchProgress } from "@/lib/helius";
import { loadHistory } from "@/lib/history";
import type { WalletHistory } from "@/lib/types";

const NO_PROGRESS: FetchProgress = { loaded: 0, currentPage: 0 };

export function useHistory() {
  const [history, setHistory] = useState<WalletHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [stopped, setStopped] = useState<string | null>(null);
  const [progress, setProgress] = useState(NO_PROGRESS);
  const abortRef = useRef<AbortController | null>(null);

  /** Pass the history on screen to carry on from where it stopped, or null to start again. */
  const load = useCallback(async (wallet: string, apiKey: string, existing: WalletHistory | null) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const current = () => abortRef.current === controller;

    setLoading(true);
    setStopped(null);
    setProgress({ loaded: existing?.transactions.length ?? 0, currentPage: 0 });
    // Another wallet's figures must not stay on screen under a new address.
    setHistory((shown) => (shown?.wallet === wallet ? shown : null));

    const result = await loadHistory(
      wallet,
      apiKey,
      existing,
      (p) => current() && setProgress(p),
      controller.signal
    );
    if (!current()) return null; // a newer load took over

    setLoading(false);
    setStopped(result.stopped);
    setHistory((shown) => (keep(shown, result.history) ? shown : result.history));
    return result;
  }, []);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  return { history, loading, stopped, progress, load, cancel, restore: setHistory };
}

/** A complete history on screen is worth more than a newer one that stopped part way. */
export function keep(shown: WalletHistory | null, fresh: WalletHistory): boolean {
  return !!shown && shown.wallet === fresh.wallet && shown.complete && !fresh.complete;
}
