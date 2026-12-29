import type { HeliusTransaction, TaxEvent, TaxEventType, TokenInfo } from "./types";
import { assetName, isKnownToken } from "./tokens";
import { getSOLPrice, isStablecoin, type PriceMap } from "./prices";
import { decimalString, knownFrom, oldestFirst, walletChange, type Movement, type WalletChange } from "./movements";

const ZERO = BigInt(0);
// Incoming amounts this small are sent to get an address noticed, not to pay.
const DUST_LAMPORTS = BigInt(100_000); // 0.0001 SOL
const DUST_USD = 0.01;

// Assets go both ways in these without one being the price of the other.
const NOT_A_TRADE = /BURN|LISTING|BID|STAKE|LIQUIDITY|DEPOSIT|WITHDRAW|CLAIM|LOAN|BORROW|REPAY|LEND|MIGRATE/;
// Burning an NFT gives back the deposits behind it, never more than this each.
const LARGEST_BURN_REFUND = BigInt(50_000_000);

/**
 * Rows for the export, oldest first. Every transaction gets at least one row.
 * `history` is everything loaded for the wallet, which can be more than the
 * year being shown.
 */
export function mapTransactionsToTaxEvents(
  transactions: HeliusTransaction[],
  wallet: string,
  tokenMap: Map<string, TokenInfo>,
  solPrices?: PriceMap,
  history: HeliusTransaction[] = transactions
): TaxEvent[] {
  const known = knownFrom(history, wallet);

  // Tokens the wallet has itself bought, sent or sold are not unasked-for.
  const used = new Set<string>();
  for (const tx of history) {
    const chosen = tx.feePayer === wallet || isBuyer(tx, wallet);
    for (const m of walletChange(tx, wallet, known).movements) {
      if (chosen || m.raw < ZERO) used.add(m.mint);
    }
  }

  return oldestFirst(transactions).flatMap((tx) => {
    const price = solPrices ? getSOLPrice(solPrices, tx.timestamp) : null;
    return mapTransaction(tx, wallet, burnRefund(tx, wallet, walletChange(tx, wallet, known)), tokenMap, price, used);
  });
}

function mapTransaction(
  tx: HeliusTransaction,
  wallet: string,
  change: WalletChange,
  tokenMap: Map<string, TokenInfo>,
  solPrice: number | null,
  used: Set<string>
): TaxEvent[] {
  const dateNote = tx.dateEstimated ? "Date estimated, the chain has none for this one. " : "";
  const what = tx.description || readableType(tx.type);
  const base = {
    date: new Date(tx.timestamp * 1000),
    txSignature: tx.signature,
    description: dateNote + what,
  };
  const main = change.movements.filter((m) => m.kind !== "RENT");
  const trade = isTrade(tx, change, main);
  const tradeValues = trade ? valueTrade(main, solPrice) : null;

  const events: TaxEvent[] = main.map((m) => {
    const incoming = m.raw > ZERO;
    const type = trade ? tradeType(tx, m) : plainType(tx, wallet, m, change);
    const value = marketValue(m, solPrice);
    // A bid is paid into escrow first, so the NFT can arrive on its own later.
    const bidUsd = type === "NFT_PURCHASE" && !trade ? bidValue(tx, main, solPrice) : null;
    const traded = tradeValues ? tradeValues.get(m) ?? null : isSaleProceeds(type) ? value : bidUsd;
    const paid = (trade || type === "NFT_PURCHASE") && incoming;
    const received = trade ? !incoming : isSaleProceeds(type);
    return {
      ...base,
      type,
      direction: incoming ? "In" : "Out",
      asset: m.kind === "SOL" ? "SOL" : assetName(m.mint, tokenMap, m.name),
      assetAddress: m.mint,
      amount: decimalString(m.raw, m.decimals),
      purchaseCostUsd: paid ? traded : null,
      proceedsUsd: received ? traded : null,
      valueUsd: value ?? traded,
      flag: flagFor(m, change.paidFee, value, tokenMap, used),
      unpriced: traded != null ? false : paid ? "paid" : received && "received",
    };
  });

  const solRow = (type: TaxEventType, raw: bigint, description: string): TaxEvent => ({
    ...base,
    type,
    direction: raw > ZERO ? "In" : "Out",
    asset: "SOL",
    assetAddress: "",
    amount: decimalString(raw, 9),
    purchaseCostUsd: null,
    proceedsUsd: null,
    valueUsd: solPrice != null ? toNumber(raw, 9) * solPrice : null,
    flag: "",
    unpriced: false,
    description: dateNote + description,
  });

  for (const m of change.movements) {
    if (m.kind !== "RENT") continue;
    events.push(
      m.raw < ZERO
        ? solRow("RENT_PAID", m.raw, "Refundable deposit to open an account")
        : solRow("RENT_RETURNED", m.raw, "Refundable deposit returned")
    );
  }

  if (change.fee > ZERO) {
    const reason = events.length === 0 ? `: ${what}` : "";
    events.push(solRow("FEE", -change.fee, `Network fee${reason}`));
  }

  if (events.length === 0) {
    events.push({
      ...base,
      type: "NO_CHANGE",
      direction: "",
      asset: "",
      assetAddress: "",
      amount: "0",
      purchaseCostUsd: null,
      proceedsUsd: null,
      valueUsd: null,
      flag: change.paidFee ? "" : "No effect on this wallet",
      unpriced: false,
    });
  }

  return events;
}

function isTrade(tx: HeliusTransaction, change: WalletChange, main: Movement[]): boolean {
  if (!main.some((m) => m.raw > ZERO) || !main.some((m) => m.raw < ZERO)) return false;
  if (tx.type === "SWAP" || tx.type === "NFT_SALE") return true;
  // Creating a token costs SOL, but nothing was bought.
  if (tx.type === "TOKEN_MINT" && !main.some((m) => m.kind === "NFT")) return false;
  return change.paidFee && !NOT_A_TRADE.test(tx.type);
}

function tradeType(tx: HeliusTransaction, m: Movement): TaxEventType {
  if (m.raw < ZERO) return m.kind === "NFT" ? "NFT_SALE" : "SELL";
  if (m.kind === "NFT") return tx.type.includes("MINT") ? "MINT" : "NFT_PURCHASE";
  return "BUY";
}

function plainType(tx: HeliusTransaction, wallet: string, m: Movement, change: WalletChange): TaxEventType {
  const { paidFee, burned } = change;
  const incoming = m.raw > ZERO;
  if (m.kind === "SOL") {
    if (!incoming && /^(STAKE_SOL|INIT_STAKE)$/.test(tx.type)) return "STAKE";
    if (incoming && (tx.type === "UNSTAKE_SOL" || tx.source === "STAKE_PROGRAM")) return "UNSTAKE";
  } else {
    if (!incoming && (burned || tx.type.includes("BURN"))) return "BURN";
    if (incoming && tx.type.includes("MINT") && paidFee) return "MINT";
    if (incoming && m.kind === "NFT" && isBuyer(tx, wallet)) return "NFT_PURCHASE";
    if (incoming && !paidFee && !senderOf(tx, wallet, m.mint)) return "AIRDROP";
  }
  if (incoming && tx.type === "NFT_SALE" && tx.events?.nft?.seller === wallet && m.kind !== "NFT") return "NFT_SALE";
  if (incoming && !paidFee && m.kind === "SOL" && /^(CLOSE|BUY)_ITEM$/.test(tx.type)) return "SALE_PROCEEDS";
  return incoming ? "TRANSFER_IN" : "TRANSFER_OUT";
}

/** Payment for something that a marketplace was already holding. */
function isSaleProceeds(type: TaxEventType): boolean {
  return type === "NFT_SALE" || type === "SALE_PROCEEDS";
}

function isBuyer(tx: HeliusTransaction, wallet: string): boolean {
  return tx.type === "NFT_SALE" && tx.events?.nft?.buyer === wallet;
}

/** The sale price of a lone NFT, when it was paid earlier and in SOL. */
function bidValue(tx: HeliusTransaction, main: Movement[], solPrice: number | null): number | null {
  const lamports = tx.events?.nft?.amount;
  if (!lamports || solPrice == null) return null;
  if (main.some((m) => m.raw < ZERO) || main.filter((m) => m.kind !== "SOL").length !== 1) return null;
  return (lamports / 1e9) * solPrice;
}

/** SOL that comes back when the wallet burns its own NFTs is a deposit, not a sale. */
function burnRefund(tx: HeliusTransaction, wallet: string, change: WalletChange): WalletChange {
  const out = change.movements.filter((m) => m.raw < ZERO);
  const refund = change.movements.find((m) => m.kind === "SOL" && m.raw > ZERO);
  const burned = (m: Movement) =>
    m.kind === "NFT" &&
    tx.tokenTransfers.some((t) => t.mint === m.mint && t.fromUserAccount && !t.toUserAccount);
  if (!refund || out.length === 0 || !out.every(burned)) return change;
  if (tx.type === "NFT_SALE" || refund.raw > LARGEST_BURN_REFUND * BigInt(out.length)) return change;

  const deposits = change.movements.filter((m) => m.kind === "RENT").reduce((sum, m) => sum + m.raw, refund.raw);
  // Burning services take their fee out of the refund. That part was paid, not returned.
  const paid = (tx.nativeTransfers ?? [])
    .filter((t) => t.fromUserAccount === wallet && t.toUserAccount !== wallet)
    .reduce((sum, t) => sum + BigInt(t.amount), ZERO);
  return {
    ...change,
    burned: true,
    movements: [
      ...change.movements.filter((m) => m !== refund && m.kind !== "RENT"),
      { kind: "RENT", mint: "", raw: deposits + paid, decimals: 9 },
      ...(paid > ZERO ? [{ kind: "SOL" as const, mint: "", raw: -paid, decimals: 9 }] : []),
    ],
  };
}

function senderOf(tx: HeliusTransaction, wallet: string, mint: string): string | null {
  const transfer = (tx.tokenTransfers ?? []).find((t) => t.mint === mint && t.toUserAccount === wallet);
  if (transfer) return transfer.fromUserAccount || null;
  return tx.events?.compressed?.find((c) => c.assetId === mint)?.oldLeafOwner ?? null;
}

function toNumber(raw: bigint, decimals: number): number {
  return Number(decimalString(raw, decimals));
}

/** Only SOL and dollar stablecoins can be priced on their own. */
function marketValue(m: Movement, solPrice: number | null): number | null {
  if (m.kind === "SOL") return solPrice != null ? toNumber(m.raw, 9) * solPrice : null;
  return isStablecoin(m.mint) ? toNumber(m.raw, m.decimals) : null;
}

/**
 * Both sides of a trade are worth the same, so the side made only of priced
 * assets sets the value. A side in dollars beats one in SOL. When a side holds
 * several assets with no price, their split is unknown and stays blank.
 */
function valueTrade(main: Movement[], solPrice: number | null): Map<Movement, number | null> {
  const sides = [main.filter((m) => m.raw > ZERO), main.filter((m) => m.raw < ZERO)];
  const totals = sides.map((side) =>
    side.reduce<number | null>((sum, m) => {
      const value = marketValue(m, solPrice);
      return sum == null || value == null ? null : sum + value;
    }, 0)
  );
  const inDollars = sides.findIndex((side) => side.every((m) => isStablecoin(m.mint)));
  const total = inDollars >= 0 ? totals[inDollars] : totals[0] ?? totals[1];

  const values = new Map<Movement, number | null>();
  for (const side of sides) {
    if (total != null && side.length === 1) {
      values.set(side[0], total);
      continue;
    }
    const unpriced = side.filter((m) => marketValue(m, solPrice) == null);
    const priced = side.reduce((sum, m) => sum + (marketValue(m, solPrice) ?? 0), 0);
    for (const m of side) {
      const own = marketValue(m, solPrice);
      const rest = total != null && unpriced.length === 1 && total >= priced ? total - priced : null;
      values.set(m, own ?? rest);
    }
  }
  return values;
}

/** Marks rows for hiding on screen. Marked rows always stay in the export. */
function flagFor(
  m: Movement,
  paidFee: boolean,
  value: number | null,
  tokenMap: Map<string, TokenInfo>,
  used: Set<string>
): string {
  if (paidFee || m.raw < ZERO) return "";
  if (m.kind === "SOL") return m.raw <= DUST_LAMPORTS ? "Dust" : "";
  if (value != null) return value < DUST_USD ? "Dust" : "";
  return isKnownToken(m.mint, tokenMap) || used.has(m.mint) ? "" : "Possible spam";
}

/** "NFT_CANCEL_LISTING" becomes "NFT cancel listing". */
export function readableType(type: string): string {
  if (type === "UNKNOWN") return "Unrecognized transaction";
  const words = type.toLowerCase().replaceAll("_", " ").replace(/\bnft\b/g, "NFT").replace(/\bsol\b/g, "SOL");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
