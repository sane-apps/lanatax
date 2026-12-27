import { HELIUS_RPC_BASE } from "./constants";
import type { TokenInfo } from "./types";
import { cleanText, formatAddress } from "./utils";

const ASSETS_PER_REQUEST = 1000;

// The tokens most often copied by fakes. Only these addresses are the real ones.
const MAJOR: [address: string, symbol: string, name: string][] = [
  ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "USD Coin"],
  ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether USD"],
  ["USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", "USDH", "USDH Hubble Stablecoin"],
  ["USD1ttGYvFfqUh3MKP2VzS1fEFGvxnnW5n1T5PXuoKS", "USD1", "World Liberty Financial USD"],
];
const majorTokens = new Map<string, TokenInfo>(
  MAJOR.map(([address, symbol, name]) => [address, { address, symbol, name, priced: true }])
);

// Letters from other alphabets that look like the ones in the names below.
const LOOKALIKES: Record<string, string> = Object.fromEntries(
  ["CСϹⅭ", "DᎠ", "HНΗᎻ", "LᏞⅬ", "NΝ", "OОΟՕ0", "SЅՏᏚ", "TТΤᎢ", "UՍ", "WԜᎳ", "AАΑ", "EЕΕ", "RᎡ", "IІΙ1", "1l|"].flatMap(
    (group) => [...group].slice(1).map((letter) => [letter, group[0]])
  )
);
/** How a name reads at a glance: no symbols, spaces, case or lookalike letters. */
function looksLike(name: string): string {
  return [...name.toUpperCase()]
    .map((c) => LOOKALIKES[c] ?? c)
    .join("")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
const protectedNames = new Map(
  [["SOL", "SOL"], ["WSOL", "SOL"], ["Solana", "SOL"], ["Wrapped SOL", "SOL"]]
    .concat(MAJOR.flatMap(([, symbol, name]) => [[symbol, symbol], [name, symbol]]))
    .map(([name, symbol]) => [looksLike(name), symbol])
);

interface Asset {
  id: string;
  content?: { metadata?: { name?: string; symbol?: string } };
  token_info?: { symbol?: string; decimals?: number; price_info?: { price_per_token?: number } };
}

/** Names for the given token addresses, from Helius with the visitor's own key. */
export async function loadTokenNames(mints: string[], apiKey: string): Promise<Map<string, TokenInfo>> {
  const found = new Map<string, TokenInfo>();
  for (let i = 0; i < mints.length; i += ASSETS_PER_REQUEST) {
    try {
      const res = await fetch(`${HELIUS_RPC_BASE}/?api-key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        referrerPolicy: "no-referrer",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getAssetBatch",
          params: { ids: mints.slice(i, i + ASSETS_PER_REQUEST), options: { showFungible: true } },
        }),
      });
      const data = await res.json();
      for (const asset of (data.result ?? []) as (Asset | null)[]) {
        if (!asset?.id) continue;
        const symbol = (asset.token_info?.symbol || asset.content?.metadata?.symbol || "").trim();
        const name = (asset.content?.metadata?.name || "").trim();
        found.set(asset.id, {
          address: asset.id,
          symbol,
          name,
          // NFTs share one symbol across a collection, so their own name is clearer.
          isNft: asset.token_info?.decimals === undefined || asset.token_info.decimals === 0,
          priced: asset.token_info?.price_info?.price_per_token != null,
        });
      }
    } catch {
      console.warn("Could not load some token names");
    }
  }
  return found;
}

export function lookupToken(mint: string, tokenMap: Map<string, TokenInfo>): TokenInfo | undefined {
  return majorTokens.get(mint) ?? tokenMap.get(mint);
}

export function isKnownToken(mint: string, tokenMap: Map<string, TokenInfo>): boolean {
  return lookupToken(mint, tokenMap)?.priced ?? false;
}

/** A readable name, or the shortened address when there is none. */
export function assetName(mint: string, tokenMap: Map<string, TokenInfo>, fallback?: string): string {
  const token = lookupToken(mint, tokenMap);
  const own = token?.isNft ? token.name || token.symbol : token?.symbol || token?.name;
  const name = cleanText(own || "") || cleanText(fallback || "") || formatAddress(mint);
  const copied = majorTokens.has(mint) ? undefined : protectedNames.get(looksLike(name));
  return copied ? `${name} (not the real ${copied})` : name;
}
