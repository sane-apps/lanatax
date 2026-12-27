"use client";

import { useState, useCallback, useRef } from "react";
import { fetchAllTransactions, fetchFailedTransactions, HeliusFetchError } from "@/lib/helius";
import type { FetchState, WalletHistory } from "@/lib/types";

const EMPTY: FetchState = {
  status: "idle",
  wallet: "",
  transactions: [],
  missingFailedFees: false,
  error: null,
  progress: { loaded: 0, currentPage: 0 },
};

export function useTransactions() {
  const [state, setState] = useState<FetchState>(EMPTY);
  const abortRef = useRef<AbortController | null>(null);

  const setHistory = useCallback((history: WalletHistory) => {
    setState({
      ...EMPTY,
      ...history,
      status: "success",
      progress: { loaded: history.transactions.length, currentPage: 0 },
    });
  }, []);

  const fetchTransactions = useCallback(
    async (wallet: string, apiKey: string): Promise<WalletHistory | null> => {
      // Cancel any in-flight request
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState({ ...EMPTY, status: "loading" });

      try {
        const transactions = await fetchAllTransactions(
          wallet,
          apiKey,
          (progress) => setState((prev) => ({ ...prev, progress })),
          controller.signal
        );

        // Losing these fees is no reason to throw away the history itself.
        let missingFailedFees = false;
        try {
          const failed = await fetchFailedTransactions(
            wallet,
            apiKey,
            (done, total) =>
              setState((prev) => ({ ...prev, progress: { ...prev.progress, failed: { done, total } } })),
            controller.signal
          );
          const known = new Set(transactions.map((tx) => tx.signature));
          transactions.push(...failed.filter((tx) => !known.has(tx.signature)));
          transactions.sort((a, b) => b.timestamp - a.timestamp || b.slot - a.slot);
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") throw err;
          missingFailedFees = true;
        }

        const history = { wallet, transactions, missingFailedFees };
        setHistory(history);
        return history;
      } catch (err) {
        // A newer fetch has taken over
        if (abortRef.current !== controller) return null;
        if (err instanceof DOMException && err.name === "AbortError") {
          setState((prev) => ({ ...prev, status: "cancelled", error: "Fetch cancelled" }));
          return null;
        }

        const message =
          err instanceof HeliusFetchError ? err.message : "An unexpected error occurred";
        setState((prev) => ({ ...prev, status: "error", error: message }));
        return null;
      }
    },
    [setHistory]
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return { ...state, fetchTransactions, cancel, setHistory };
}
