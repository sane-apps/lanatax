import { HELIUS_API_BASE, HELIUS_PAGE_LIMIT, HELIUS_RPC_BASE } from "./constants";
import type { HeliusTransaction } from "./types";

const SIGNATURES_PER_PAGE = 1000;
// Helius allows 10 of these a second on the free plan.
const FAILED_AT_ONCE = 5;
const FAILED_PAUSE_MS = 600;

export interface FetchProgress {
  loaded: number;
  currentPage: number;
  /** Time of the oldest transaction read so far, in seconds. */
  reached?: number;
  /** Set while the fees of failed transactions are being read. */
  failed?: { done: number; total: number };
}

export class HeliusFetchError extends Error {
  constructor(
    message: string,
    public statusCode?: number
  ) {
    super(message);
    this.name = "HeliusFetchError";
  }
}

/**
 * Adds every transaction to `into`, newest first, and returns it. If `into`
 * already holds some, reading carries on below the oldest of them. Whatever
 * arrived before an error or a cancel is still in `into`.
 */
export async function fetchAllTransactions(
  wallet: string,
  apiKey: string,
  onProgress?: (progress: FetchProgress) => void,
  signal?: AbortSignal,
  into: HeliusTransaction[] = []
): Promise<HeliusTransaction[]> {
  const seen = new Set(into.map((tx) => tx.signature));
  let lastSignature = into.at(-1)?.signature;
  let page = 0;

  while (true) {
    if (signal?.aborted) {
      throw new DOMException("Fetch cancelled", "AbortError");
    }

    const url = buildUrl(wallet, apiKey, lastSignature);
    const transactions = await fetchPage(url, signal);

    // The API says to go on until a page is empty, a short page is not the end.
    if (transactions.length === 0) break;

    const fresh = transactions.filter((tx) => {
      if (seen.has(tx.signature)) return false;
      seen.add(tx.signature);
      return true;
    });
    if (!fresh.length) throw new HeliusFetchError("Helius repeated a page. Load the rest to try again.");
    into.push(...estimateMissingDates(fresh.map((tx) => slim(tx, wallet))));
    page++;

    onProgress?.({
      loaded: into.length,
      currentPage: page,
      reached: into.at(-1)?.timestamp,
    });

    lastSignature = fresh[fresh.length - 1].signature;

    // Inter-page delay to avoid 403 bans from rapid pagination
    await sleep(500, signal);
  }

  return into;
}

/**
 * Everything newer than what is already known, newest first. A part-loaded
 * history can be days old, and what came in since then sits above it.
 */
export async function fetchNewerTransactions(
  wallet: string,
  apiKey: string,
  known: HeliusTransaction[],
  onProgress?: (progress: FetchProgress) => void,
  signal?: AbortSignal
): Promise<HeliusTransaction[]> {
  const have = new Set(known.map((tx) => tx.signature));
  const seen = new Set<string>();
  const newer: HeliusTransaction[] = [];
  let before: string | undefined;

  while (true) {
    const page = await fetchPage(buildUrl(wallet, apiKey, before), signal);
    // Older ones below the last known are left for the caller, in their order.
    const lastKnown = page.findLastIndex((tx) => have.has(tx.signature));
    const fresh = (lastKnown < 0 ? page : page.slice(0, lastKnown)).filter((tx) => {
      if (have.has(tx.signature) || seen.has(tx.signature)) return false;
      seen.add(tx.signature);
      return true;
    });
    newer.push(...estimateMissingDates(fresh.map((tx) => slim(tx, wallet))));
    if (page.length === 0 || lastKnown >= 0) return newer;
    if (!fresh.length) throw new HeliusFetchError("Helius repeated a page. Load the rest to try again.");
    before = fresh[fresh.length - 1].signature;
    onProgress?.({ loaded: known.length + newer.length, currentPage: 0 });
    await sleep(500, signal);
  }
}

// Blocks have times from about here on.
const FIRST_DATED = { slot: 40_949_556, timestamp: Date.UTC(2020, 9, 12, 5, 16, 5) / 1000 };
const SECONDS_PER_SLOT = 0.55;

/** The earliest transactions come with no time at all. Block numbers give a fair guess. */
export function estimateMissingDates(transactions: HeliusTransaction[]): HeliusTransaction[] {
  return transactions.map((tx) => {
    if (tx.timestamp) return tx;
    const seconds = Math.round((FIRST_DATED.slot - tx.slot) * SECONDS_PER_SLOT);
    return { ...tx, timestamp: FIRST_DATED.timestamp - Math.max(seconds, 1), dateEstimated: true };
  });
}

/** Keep only what concerns this wallet, so that more history fits in the browser's storage. */
export function slim(tx: HeliusTransaction, wallet: string): HeliusTransaction {
  const { nft, compressed } = tx.events ?? {};
  // Records from before late 2021 often leave the owner of a token account out.
  const keep = (owner: string) => !owner || owner === wallet || tx.type === "NFT_SALE";
  // Accounts of others matter only as deposits this wallet paid or got back,
  // or in a sale, where the NFT can leave an account the marketplace controls.
  const accountData = (tx.accountData ?? []).filter(
    (a) =>
      a.account === wallet ||
      a.tokenBalanceChanges?.some((c) => keep(c.userAccount)) ||
      tx.type === "NFT_SALE" ||
      a.nativeBalanceChange !== 0
  ).map((a) => ({
    ...a,
    tokenBalanceChanges: (a.tokenBalanceChanges ?? []).filter((c) => keep(c.userAccount)),
  }));
  const mints = new Set(accountData.flatMap((a) => a.tokenBalanceChanges.map((c) => c.mint)));
  return {
    signature: tx.signature,
    description: tx.description,
    type: tx.type,
    source: tx.source,
    fee: tx.fee,
    feePayer: tx.feePayer,
    slot: tx.slot,
    timestamp: tx.timestamp,
    transactionError: tx.transactionError,
    nativeTransfers: (tx.nativeTransfers ?? []).filter(
      (t) => t.amount > 0 && (t.fromUserAccount === wallet || t.toUserAccount === wallet)
    ),
    tokenTransfers: (tx.tokenTransfers ?? []).filter((t) => mints.has(t.mint)).map((t) => ({
      fromUserAccount: t.fromUserAccount,
      toUserAccount: t.toUserAccount,
      ...(t.fromUserAccount === wallet && { fromTokenAccount: t.fromTokenAccount }),
      ...(t.toUserAccount === wallet && { toTokenAccount: t.toTokenAccount }),
      mint: t.mint,
      tokenStandard: t.tokenStandard,
    })),
    accountData,
    events: {
      ...(nft && { nft: { seller: nft.seller, buyer: nft.buyer, amount: nft.amount, nfts: nft.nfts } }),
      ...(compressed && {
        compressed: compressed.map((c) => ({
          type: c.type,
          assetId: c.assetId,
          newLeafOwner: c.newLeafOwner,
          oldLeafOwner: c.oldLeafOwner,
          oldLeafDelegate: c.oldLeafDelegate,
          metadata: c.metadata && { name: c.metadata.name },
        })),
      }),
    },
  };
}

interface SignatureInfo {
  signature: string;
  err: unknown;
}

interface RawTransaction {
  slot: number;
  blockTime: number | null;
  meta: { fee: number; preBalances: number[]; postBalances: number[] };
  transaction: { message: { accountKeys: string[] } };
}

/**
 * Transactions that failed still cost a network fee, and the history above
 * leaves them out. Returns the ones that this wallet paid for.
 */
export async function fetchFailedTransactions(
  wallet: string,
  apiKey: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<HeliusTransaction[]> {
  const failed: string[] = [];
  const seen = new Set<string>();
  let before: string | undefined;
  while (true) {
    const page = await rpc<SignatureInfo[]>(apiKey, "getSignaturesForAddress", [
      wallet,
      { limit: SIGNATURES_PER_PAGE, ...(before && { before }) },
    ], signal);
    if (page.length === 0) break;
    const previous = before;
    for (const { signature, err } of page) {
      if (seen.has(signature)) continue;
      seen.add(signature);
      if (err != null) failed.push(signature);
      before = signature;
    }
    if (before === previous) throw new HeliusFetchError("Helius repeated a page of transaction fees.");
  }

  const paid: HeliusTransaction[] = [];
  for (let i = 0; i < failed.length; i += FAILED_AT_ONCE) {
    onProgress?.(i, failed.length);
    if (i > 0) await sleep(FAILED_PAUSE_MS, signal);
    const group = failed.slice(i, i + FAILED_AT_ONCE);
    const found = await Promise.all(
      group.map((signature) =>
        rpc<RawTransaction | null>(apiKey, "getTransaction", [
          signature,
          { encoding: "json", maxSupportedTransactionVersion: 0 },
        ], signal)
      )
    );
    found.forEach((tx, n) => {
      if (!tx || tx.blockTime == null) {
        throw new HeliusFetchError("A failed transaction could not be read.");
      }
      if (tx.transaction.message.accountKeys[0] !== wallet) return;
      paid.push({
        signature: group[n],
        description: "Failed transaction",
        type: "FAILED",
        source: "",
        fee: tx.meta.fee,
        feePayer: wallet,
        slot: tx.slot,
        timestamp: tx.blockTime,
        transactionError: "failed",
        nativeTransfers: [],
        tokenTransfers: [],
        accountData: [
          {
            account: wallet,
            nativeBalanceChange: tx.meta.postBalances[0] - tx.meta.preBalances[0],
            tokenBalanceChanges: [],
          },
        ],
        events: {},
      });
    });
  }
  return paid;
}

async function rpc<T>(
  apiKey: string,
  method: string,
  params: unknown[],
  signal?: AbortSignal
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${HELIUS_RPC_BASE}/?api-key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      referrerPolicy: "no-referrer",
      signal,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await sleep(Math.pow(2, attempt) * 1000, signal);
      continue;
    }
    if (!res.ok) throw new HeliusFetchError(`Helius error ${res.status}`, res.status);
    const data = await res.json();
    if (data.error) throw new HeliusFetchError(data.error.message);
    return data.result as T;
  }
}

function buildUrl(
  wallet: string,
  apiKey: string,
  before?: string
): string {
  const params = new URLSearchParams({
    "api-key": apiKey,
    limit: String(HELIUS_PAGE_LIMIT),
    // Without this, tokens sent to the wallet by others are left out.
    "token-accounts": "balanceChanged",
  });
  if (before) {
    params.set("before-signature", before);
  }
  return `${HELIUS_API_BASE}/addresses/${wallet}/transactions?${params}`;
}

async function fetchPage(
  url: string,
  signal?: AbortSignal,
  retries = 0
): Promise<HeliusTransaction[]> {
  const MAX_RETRIES = 5;

  try {
    const res = await fetch(url, { signal, referrerPolicy: "no-referrer" });

    if (res.status === 429) {
      if (retries >= MAX_RETRIES) {
        throw new HeliusFetchError("Too many requests to Helius. Wait a minute and try again — this is normal for large wallets.", 429);
      }
      const delay = Math.pow(2, retries) * 1000;
      await sleep(delay, signal);
      return fetchPage(url, signal, retries + 1);
    }

    if (res.status === 401) {
      throw new HeliusFetchError(
        "Your Helius API key is invalid or expired. Generate a new one at dev.helius.xyz.",
        res.status
      );
    }

    if (res.status === 403) {
      throw new HeliusFetchError(
        "Your Helius API key was temporarily blocked (too many requests). Wait a few minutes and try again.",
        res.status
      );
    }

    if (!res.ok) {
      throw new HeliusFetchError(
        `Something went wrong fetching transactions (error ${res.status}). Please try again.`,
        res.status
      );
    }

    const data = await res.json();
    if (!Array.isArray(data)) {
      throw new HeliusFetchError("Unexpected response format from Helius API");
    }

    return data as HeliusTransaction[];
  } catch (err) {
    if (err instanceof HeliusFetchError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new HeliusFetchError(
      "Network error — check your internet connection and try again."
    );
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Fetch cancelled", "AbortError"));
    });
  });
}
