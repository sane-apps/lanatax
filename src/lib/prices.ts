import { STABLECOINS } from "./constants";

const STABLECOIN_MINTS = new Set(STABLECOINS.map((coin) => coin.address));

// Map of UTC date "YYYY-MM-DD" -> SOL price in USD at the end of that day
export type PriceMap = Map<string, number>;

/** `public/sol-prices.json`: one price per day from `start`, null where there is none. */
export interface PriceFile {
  start: string;
  prices: (number | null)[];
}

export function readPriceFile(file: PriceFile): PriceMap {
  const first = Date.parse(file.start);
  const map: PriceMap = new Map();
  file.prices.forEach((price, i) => {
    if (typeof price === "number" && price > 0) map.set(dateKey(first + i * 86_400_000), price);
  });
  return map;
}

/** Daily SOL prices from this site. Null when they could not be loaded. */
export async function loadSOLPrices(): Promise<PriceMap | null> {
  try {
    const res = await fetch("/sol-prices.json");
    if (!res.ok) return null;
    const map = readPriceFile(await res.json());
    return map.size > 0 ? map : null;
  } catch {
    return null;
  }
}

/** The close of that very day. A neighbouring day's price is never used instead. */
export function getSOLPrice(prices: PriceMap, timestamp: number): number | null {
  return prices.get(dateKey(timestamp * 1000)) ?? null;
}

function dateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isStablecoin(mint: string): boolean {
  return STABLECOIN_MINTS.has(mint);
}

export function isSOLMint(mint: string): boolean {
  return (
    mint === "So11111111111111111111111111111111111111112" ||
    mint === "So11111111111111111111111111111111111111111"
  );
}
