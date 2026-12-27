import { HELIUS_RPC_BASE } from "./constants";
import type { TokenInfo } from "./types";
import { formatAddress } from "./utils";

const ASSETS_PER_REQUEST = 1000;

// The tokens most often copied by fakes. Only these addresses are the real ones.
const MAJOR: [address: string, symbol: string, name: string][] = [
  ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "USD Coin"],
  ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether USD"],
];
const majorTokens = new Map<string, TokenInfo>(
  MAJOR.map(([address, symbol, name]) => [address, { address, symbol, name, priced: true }])
);
const protectedNames = new Set(["SOL", "WSOL", ...MAJOR.map(([, symbol]) => symbol)]);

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
  const name = (token?.isNft ? token.name || token.symbol : token?.symbol || token?.name) || fallback || formatAddress(mint);
  const pretender = !majorTokens.has(mint) && protectedNames.has(name.trim().toUpperCase());
  return pretender ? `${name} (not the real ${name.trim().toUpperCase()})` : name;
}
