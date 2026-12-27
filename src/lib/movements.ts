import { isSOLMint } from "./prices";
import type { AccountData, HeliusTransaction } from "./types";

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
}

const ZERO = BigInt(0);
// Deposit for a standard token account, in lamports: classic and Token-2022.
const ACCOUNT_RENT = new Set([2039280, 2074080]);

export function abs(value: bigint): bigint {
  return value < ZERO ? -value : value;
}

/** Token accounts and compressed NFTs the wallet has owned anywhere in its history. */
export function everOwned(transactions: HeliusTransaction[], wallet: string): Set<string> {
  const own = new Set<string>();
  for (const tx of transactions) {
    for (const account of tx.accountData ?? []) {
      for (const change of account.tokenBalanceChanges ?? []) {
        if (change.userAccount === wallet) own.add(change.tokenAccount);
      }
    }
    for (const event of tx.events?.compressed ?? []) {
      if (event.newLeafOwner === wallet) own.add(event.assetId);
    }
  }
  return own;
}

export function walletChange(tx: HeliusTransaction, wallet: string, own: Set<string>): WalletChange {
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
        (soldHere && raw < ZERO && own.has(change.tokenAccount));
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

  const rent = rentChange(accounts, wallet, own, wrappedSol, sol, paidFee);
  if (rent !== ZERO) {
    sol -= rent;
    movements.push({ kind: "RENT", mint: "", raw: rent, decimals: 9 });
  }
  if (sol !== ZERO) movements.push({ kind: "SOL", mint: "", raw: sol, decimals: 9 });

  for (const [mint, { raw, decimals }] of tokens) {
    if (raw === ZERO) continue;
    movements.push({ kind: isNft(tx, mint, raw, decimals) ? "NFT" : "TOKEN", mint, raw, decimals });
  }
  movements.push(...compressedNfts(tx, wallet, own));

  return { fee, paidFee, movements };
}

/**
 * The refundable deposit Solana takes to open a token account. It is split from
 * the SOL movement so that it does not look like part of a trade or a payment.
 * Below zero was paid by the wallet, above zero came back to it.
 */
function rentChange(
  accounts: AccountData[],
  wallet: string,
  own: Set<string>,
  wrappedSol: bigint,
  sol: bigint,
  paidFee: boolean
): bigint {
  let ownDeposits = -wrappedSol; // a wrapped SOL account also holds the SOL itself
  let otherDeposits = ZERO;
  for (const { account, nativeBalanceChange } of accounts) {
    if (account === wallet || nativeBalanceChange === 0) continue;
    if (own.has(account)) ownDeposits += BigInt(nativeBalanceChange);
    else if (ACCOUNT_RENT.has(Math.abs(nativeBalanceChange))) otherDeposits += BigInt(nativeBalanceChange);
  }

  if (sol === ZERO) return ZERO;
  let rent = ZERO;
  if (ownDeposits > ZERO && paidFee) rent -= ownDeposits;
  if (ownDeposits < ZERO && (paidFee || sol >= -ownDeposits)) rent -= ownDeposits;
  // Accounts opened for somebody else, or closed before they ever held a token.
  if (paidFee && otherDeposits > ZERO && sol - rent <= -otherDeposits) rent -= otherDeposits;
  if (paidFee && otherDeposits < ZERO && sol - rent >= -otherDeposits) rent -= otherDeposits;
  return rent;
}

function isNft(tx: HeliusTransaction, mint: string, raw: bigint, decimals: number): boolean {
  if (decimals !== 0) return false;
  const standard = (tx.tokenTransfers ?? []).find((t) => t.mint === mint)?.tokenStandard ?? "";
  if (/NonFungible/i.test(standard)) return true;
  return !/^Fungible/i.test(standard) && abs(raw) === BigInt(1);
}

/** Compressed NFTs have no token balance, so they come from their own event. */
function compressedNfts(tx: HeliusTransaction, wallet: string, own: Set<string>): Movement[] {
  const net = new Map<string, { raw: bigint; name?: string }>();
  for (const event of tx.events?.compressed ?? []) {
    const burn = /BURN/.test(event.type);
    // Burns do not name the owner.
    const burnedMine = burn && (own.has(event.assetId) || event.oldLeafDelegate === wallet);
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
