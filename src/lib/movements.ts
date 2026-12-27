import { PublicKey } from "@solana/web3.js";
import { isSOLMint } from "./prices";
import type { HeliusTransaction } from "./types";

/**
 * What one transaction did to one wallet, taken from the balance changes the
 * chain recorded. Transfers between other people in the same transaction never
 * count. Amounts are whole base units (lamports for SOL), so sums are exact.
 */
export interface Movement {
  kind: "SOL" | "TOKEN" | "NFT" | "RENT";
  /** Token address. Empty for SOL and rent. */
  mint: string;
  /** Above zero came in, below zero went out. */
  raw: bigint;
  decimals: number;
  /** Name carried by the transaction itself, for compressed NFTs. */
  name?: string;
}

export interface WalletChange {
  /** Network fee in lamports, only when this wallet paid it. */
  fee: bigint;
  paidFee: boolean;
  movements: Movement[];
  /** Everything sent was the wallet burning its own NFTs. */
  burned?: boolean;
}

const ZERO = BigInt(0);
// Deposit for a standard token account, in lamports: classic and Token-2022.
const ACCOUNT_RENT = new Set([2039280, 2074080]);

export function abs(value: bigint): bigint {
  return value < ZERO ? -value : value;
}

/** What the wallet's whole history says that one transaction alone does not. */
export interface Known {
  /** Token accounts the wallet has owned. */
  accounts: Set<string>;
  /** Balance changes with no owner named, in an account that was the wallet's by then. */
  unnamed: Set<string>;
  /** Small deposits the wallet paid into an account and later got back in full. */
  deposits: Set<string>;
  /** Burns of compressed NFTs the wallet held. The burn does not name the owner. */
  burns: Set<string>;
}

// Listing or opening an account locks up less than this.
const LARGEST_DEPOSIT = 20_000_000;

const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/** The address of the wallet's standard account for a token, worked out from the two. */
function standardAccountOf(wallet: string): (mint: string) => string | null {
  const found = new Map<string, string | null>();
  return (mint) => {
    if (!found.has(mint)) {
      let address: string | null = null;
      try {
        const seeds = [wallet, TOKEN_PROGRAM, mint].map((part) => new PublicKey(part).toBuffer());
        address = PublicKey.findProgramAddressSync(seeds, ATA_PROGRAM)[0].toBase58();
      } catch {
        // Not a real address
      }
      found.set(mint, address);
    }
    return found.get(mint) ?? null;
  };
}

export function knownFrom(transactions: HeliusTransaction[], wallet: string): Known {
  const known: Known = { accounts: new Set(), unnamed: new Set(), deposits: new Set(), burns: new Set() };
  const opened = new Set<string>();
  const held = new Set<string>();
  const standardAccount = standardAccountOf(wallet);

  for (const tx of oldestFirst(transactions)) {
    const flow = solFlow(tx, wallet);
    const payment = /STAKE/.test(tx.type + tx.source) || (tx.type === "TRANSFER" && tx.source === "SYSTEM_PROGRAM");
    for (const { account, nativeBalanceChange, tokenBalanceChanges } of tx.accountData ?? []) {
      for (const change of tokenBalanceChanges ?? []) {
        if (change.userAccount === wallet || (!change.userAccount && standardAccount(change.mint) === change.tokenAccount)) {
          known.accounts.add(change.tokenAccount);
        }
      }
      if (account === wallet) continue;
      const deposit = `${account}:${Math.abs(nativeBalanceChange)}`;
      if (nativeBalanceChange > 0 && nativeBalanceChange <= LARGEST_DEPOSIT && !payment) {
        if (flow.paidTo(account) === nativeBalanceChange) opened.add(deposit);
      } else if (nativeBalanceChange < 0 && opened.has(deposit) && flow.returnedFrom(account, -nativeBalanceChange)) {
        known.deposits.add(deposit);
      }
    }
    for (const transfer of tx.tokenTransfers ?? []) {
      if (transfer.fromUserAccount === wallet && transfer.fromTokenAccount) known.accounts.add(transfer.fromTokenAccount);
      if (transfer.toUserAccount === wallet && transfer.toTokenAccount) known.accounts.add(transfer.toTokenAccount);
    }
    // Only what is known up to here counts: an account can have had another owner before.
    for (const { tokenAccount, userAccount } of (tx.accountData ?? []).flatMap((a) => a.tokenBalanceChanges ?? [])) {
      if (!userAccount && known.accounts.has(tokenAccount)) known.unnamed.add(`${tx.signature}:${tokenAccount}`);
    }
    for (const event of tx.events?.compressed ?? []) {
      if (event.newLeafOwner === wallet) held.add(event.assetId);
      else if (/BURN/.test(event.type) && held.delete(event.assetId)) {
        known.burns.add(`${tx.signature}:${event.assetId}`);
      } else if (event.oldLeafOwner === wallet) held.delete(event.assetId);
    }
  }
  return known;
}

/** Who paid whom in SOL, as far as this wallet is concerned. */
function solFlow(tx: HeliusTransaction, wallet: string) {
  const transfers = tx.nativeTransfers ?? [];
  const total = (from: string, to: string) =>
    transfers.reduce((sum, t) => (t.fromUserAccount === from && t.toUserAccount === to ? sum + t.amount : sum), 0);
  const change = tx.accountData.find((a) => a.account === wallet)?.nativeBalanceChange ?? 0;
  const listed = transfers.reduce(
    (sum, t) => sum + (t.toUserAccount === wallet ? t.amount : 0) - (t.fromUserAccount === wallet ? t.amount : 0),
    0
  );
  // Closing an account often pays out without being listed as a transfer.
  const unlisted = change + (tx.feePayer === wallet ? tx.fee : 0) - listed;
  return {
    paidTo: (account: string) => total(wallet, account),
    returnedFrom: (account: string, size: number) =>
      total(account, wallet) >= size || (total(account, wallet) === 0 && unlisted >= size),
  };
}

export function oldestFirst(transactions: HeliusTransaction[]): HeliusTransaction[] {
  return [...transactions].sort((a, b) => a.timestamp - b.timestamp || a.slot - b.slot);
}

export function walletChange(tx: HeliusTransaction, wallet: string, known: Known): WalletChange {
  const paidFee = tx.feePayer === wallet;
  const fee = paidFee ? BigInt(tx.fee) : ZERO;
  const accounts = tx.accountData ?? [];
  // A marketplace can hold the authority over a listed NFT while it still sits
  // in the seller's own token account, so the sale leaves that account.
  const soldHere = tx.type === "NFT_SALE" && tx.events?.nft?.seller === wallet;

  let sol = fee;
  let wrappedSol = ZERO;
  const tokens = new Map<string, { raw: bigint; decimals: number }>();

  for (const account of accounts) {
    if (account.account === wallet) sol += BigInt(account.nativeBalanceChange);
    for (const change of account.tokenBalanceChanges ?? []) {
      const raw = BigInt(change.rawTokenAmount.tokenAmount);
      const mine =
        change.userAccount === wallet ||
        // Records from before late 2021 often leave the owner out.
        known.unnamed.has(`${tx.signature}:${change.tokenAccount}`) ||
        (soldHere && raw < ZERO && known.accounts.has(change.tokenAccount));
      if (!mine) continue;
      if (isSOLMint(change.mint)) {
        wrappedSol += raw;
        continue;
      }
      const entry = tokens.get(change.mint) ?? { raw: ZERO, decimals: change.rawTokenAmount.decimals };
      entry.raw += raw;
      tokens.set(change.mint, entry);
    }
  }
  sol += wrappedSol; // SOL and wrapped SOL are one asset

  const movements: Movement[] = [];

  const rent = rentChange(tx, wallet, known, wrappedSol, sol);
  if (rent !== ZERO) {
    sol -= rent;
    movements.push({ kind: "RENT", mint: "", raw: rent, decimals: 9 });
  }
  if (sol !== ZERO) movements.push({ kind: "SOL", mint: "", raw: sol, decimals: 9 });

  for (const [mint, { raw, decimals }] of tokens) {
    if (raw === ZERO) continue;
    movements.push({ kind: isNft(tx, mint, raw, decimals) ? "NFT" : "TOKEN", mint, raw, decimals });
  }
  movements.push(...compressedNfts(tx, wallet, known));

  return { fee, paidFee, movements };
}

/**
 * The refundable deposit Solana takes to open a token account. It is split from
 * the SOL movement so that it does not look like part of a trade or a payment.
 * Below zero was paid by the wallet, above zero came back to it.
 */
function rentChange(
  tx: HeliusTransaction,
  wallet: string,
  known: Known,
  wrappedSol: bigint,
  sol: bigint
): bigint {
  const flow = solFlow(tx, wallet);
  const paidFee = tx.feePayer === wallet;
  let ownDeposits = -wrappedSol; // a wrapped SOL account also holds the SOL itself
  let paid = ZERO;
  let returned = ZERO;
  for (const { account, nativeBalanceChange, tokenBalanceChanges } of tx.accountData ?? []) {
    if (account === wallet || nativeBalanceChange === 0) continue;
    const size = Math.abs(nativeBalanceChange);
    if (known.accounts.has(account)) {
      if (nativeBalanceChange > 0 && flow.paidTo(account) === 0) {
        // Somebody else paid to open it, so all that is ours is wrapped SOL.
        for (const change of tokenBalanceChanges ?? []) {
          if (isSOLMint(change.mint)) ownDeposits += BigInt(change.rawTokenAmount.tokenAmount);
        }
        continue;
      }
      ownDeposits += BigInt(nativeBalanceChange);
      continue;
    }
    // Accounts opened for somebody else, closed before they ever held a token,
    // or opened by a marketplace for a listing. When someone else pays the fee,
    // only a deposit this wallet is known to have made counts.
    const matched = known.deposits.has(`${account}:${size}`);
    if (!matched && !(paidFee && ACCOUNT_RENT.has(size))) continue;
    if (nativeBalanceChange > 0 && flow.paidTo(account) === size) paid += BigInt(size);
    if (nativeBalanceChange < 0 && flow.returnedFrom(account, size)) returned += BigInt(size);
  }

  if (sol === ZERO) return ZERO;
  let rent = ZERO;
  if (ownDeposits > ZERO && paidFee) rent -= ownDeposits;
  if (ownDeposits < ZERO && (paidFee || sol >= -ownDeposits)) rent -= ownDeposits;
  if (paid > ZERO && sol - rent <= -paid) rent -= paid;
  if (returned > ZERO && sol - rent >= returned) rent += returned;
  return rent;
}

function isNft(tx: HeliusTransaction, mint: string, raw: bigint, decimals: number): boolean {
  if (decimals !== 0) return false;
  const standard = (tx.tokenTransfers ?? []).find((t) => t.mint === mint)?.tokenStandard ?? "";
  if (/NonFungible/i.test(standard)) return true;
  return !/^Fungible/i.test(standard) && abs(raw) === BigInt(1);
}

/** Compressed NFTs have no token balance, so they come from their own event. */
function compressedNfts(tx: HeliusTransaction, wallet: string, known: Known): Movement[] {
  const net = new Map<string, { raw: bigint; name?: string }>();
  for (const event of tx.events?.compressed ?? []) {
    const burn = /BURN/.test(event.type);
    const burnedMine =
      burn && (known.burns.has(`${tx.signature}:${event.assetId}`) || event.oldLeafDelegate === wallet);
    const from = event.oldLeafOwner ?? (burnedMine ? wallet : null);
    const to = burn ? null : event.newLeafOwner;
    if (from === to || (from !== wallet && to !== wallet)) continue;
    const entry = net.get(event.assetId) ?? { raw: ZERO };
    entry.raw += BigInt(to === wallet ? 1 : -1);
    entry.name = event.metadata?.name || entry.name;
    net.set(event.assetId, entry);
  }
  return [...net]
    .filter(([, { raw }]) => raw !== ZERO)
    .map(([mint, { raw, name }]) => ({ kind: "NFT" as const, mint, raw, decimals: 0, name }));
}

/** Plain digits, never "1e-7", with nothing lost to rounding. */
export function decimalString(raw: bigint, decimals: number): string {
  const digits = abs(raw).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals ? digits.slice(-decimals).replace(/0+$/, "") : "";
  return fraction ? `${whole}.${fraction}` : whole;
}
