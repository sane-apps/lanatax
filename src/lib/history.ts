import {
  fetchAllTransactions,
  fetchFailedTransactions,
  fetchNewerTransactions,
  HeliusFetchError,
  type FetchProgress,
} from "./helius";
import type { HeliusTransaction, WalletHistory } from "./types";
import { allYears, type YearChoice, yearOf, yearStart } from "./years";

// Everything is loaded newest first and in one go. Telling a refundable deposit
// or a spam token apart takes the whole history, so a single year read alone
// could differ from the same year read with the others.

export type Coverage = "none" | "partial" | "full";

// Block times can run very slightly out of order around midnight on 1 January.
const EDGE_SLACK_SECONDS = 3600;

/** How far back the history goes, in seconds. Null when nothing is loaded. */
export function reachedBackTo(history: WalletHistory): number | null {
  // Preserve the API cursor order for resuming, even when block times reverse.
  return history.transactions.reduce<number | null>(
    (oldest, tx) => oldest == null || tx.timestamp < oldest ? tx.timestamp : oldest,
    null
  );
}

export function yearCoverage(history: WalletHistory, year: number): Coverage {
  if (history.complete) return "full";
  const reached = reachedBackTo(history);
  if (reached == null) return "none";
  if (reached < yearStart(year) - EDGE_SLACK_SECONDS) return "full";
  return yearOf(reached) <= year ? "partial" : "none";
}

export function choiceCoverage(history: WalletHistory, choice: YearChoice): Coverage {
  if (choice !== "all") return yearCoverage(history, choice);
  if (history.complete) return "full";
  return history.transactions.length > 0 ? "partial" : "none";
}

export function transactionsIn(history: WalletHistory, choice: YearChoice): HeliusTransaction[] {
  if (choice === "all") return history.transactions;
  return history.transactions.filter((tx) => yearOf(tx.timestamp) === choice);
}

/** One tab per year with activity or not read to its end, newest first. */
export function yearTabs(history: WalletHistory, chosen: YearChoice, now: Date) {
  const counts = new Map<number, number>();
  for (const tx of history.transactions) {
    const year = yearOf(tx.timestamp);
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  return allYears(now)
    .map((year) => ({ year, count: counts.get(year) ?? 0, coverage: yearCoverage(history, year) }))
    .filter((t) => t.count > 0 || t.coverage !== "full" || t.year === chosen);
}

export interface LoadResult {
  history: WalletHistory;
  /** Why loading stopped early, or null when it did not. */
  stopped: string | null;
}

/**
 * Loads the history of a wallet, or the rest of one that stopped part way.
 * Never throws: what had arrived by then is kept and marked as incomplete.
 */
export async function loadHistory(
  wallet: string,
  apiKey: string,
  existing: WalletHistory | null,
  onProgress?: (progress: FetchProgress) => void,
  signal?: AbortSignal
): Promise<LoadResult> {
  const resume = existing && existing.wallet === wallet && !existing.complete ? existing : null;
  let transactions = [...(resume?.transactions ?? [])];

  try {
    // Joined on only once all of it is here, so there is never a gap in between.
    if (resume) {
      const newer = await fetchNewerTransactions(wallet, apiKey, transactions, onProgress, signal);
      transactions = [...newer, ...transactions];
    }
    await fetchAllTransactions(wallet, apiKey, onProgress, signal, transactions);
  } catch (err) {
    return { history: { wallet, transactions, missingFailedFees: true, complete: false }, stopped: reason(err) };
  }

  // Losing these fees is no reason to throw away the history itself.
  const loaded = transactions.length;
  try {
    const failed = await fetchFailedTransactions(
      wallet,
      apiKey,
      (done, total) => onProgress?.({ loaded, currentPage: 0, failed: { done, total } }),
      signal
    );
    const known = new Set(transactions.map((tx) => tx.signature));
    transactions.push(...failed.filter((tx) => !known.has(tx.signature)));
    transactions.sort((a, b) => b.timestamp - a.timestamp || b.slot - a.slot);
    return { history: { wallet, transactions, missingFailedFees: false, complete: true }, stopped: null };
  } catch {
    return { history: { wallet, transactions, missingFailedFees: true, complete: true }, stopped: null };
  }
}

function reason(err: unknown): string {
  if (err instanceof DOMException && err.name === "AbortError") return "Loading was cancelled.";
  return err instanceof HeliusFetchError ? err.message : "An unexpected error occurred.";
}

export function readSavedHistory(raw: string | null): WalletHistory | null {
  try {
    const saved = JSON.parse(raw ?? "");
    if (typeof saved.wallet !== "string" || typeof saved.complete !== "boolean") return null;
    return Array.isArray(saved.transactions) && saved.transactions.length > 0 ? saved : null;
  } catch {
    return null;
  }
}
