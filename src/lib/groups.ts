import type { HeliusTransaction, TaxEvent } from "./types";

/** The few groups the timeline and chart sort transactions into. */
export const GROUPS = {
  swaps: { label: "Swaps", color: "#3B82F6" },
  transfers: { label: "Transfers", color: "#34D399" },
  nfts: { label: "NFTs", color: "#F472B6" },
  rewards: { label: "Rewards & staking", color: "#FBBF24" },
  upkeep: { label: "Account upkeep", color: "#A78BFA" },
  other: { label: "Other", color: "#CBD5E1" },
} as const;

export type Group = keyof typeof GROUPS;
export const GROUP_KEYS = Object.keys(GROUPS) as Group[];

/** Sorted by what happened to this wallet first, then by the kind of transaction. */
export function groupOf(tx: HeliusTransaction, events: TaxEvent[]): Group {
  const has = (...types: TaxEvent["type"][]) => events.some((e) => types.includes(e.type));
  if (/NFT|BID/.test(tx.type) || has("NFT_PURCHASE", "NFT_SALE", "SALE_PROCEEDS")) return "nfts";
  if (tx.type === "SWAP" || has("BUY", "SELL")) return "swaps";
  if (/STAKE|CLAIM|REWARD|AIRDROP/.test(tx.type) || has("AIRDROP", "STAKE", "UNSTAKE")) return "rewards";
  if (events.every((e) => ["FEE", "RENT_PAID", "RENT_RETURNED", "NO_CHANGE"].includes(e.type))) return "upkeep";
  if (tx.type === "TRANSFER" || has("TRANSFER_IN", "TRANSFER_OUT")) return "transfers";
  return "other";
}
