export const HELIUS_API_BASE = "https://api.helius.xyz/v0";
export const HELIUS_RPC_BASE = "https://mainnet.helius-rpc.com";
export const HELIUS_PAGE_LIMIT = 100;

export const STORAGE_KEYS = {
  WALLET: "lanatax_wallet",
  API_KEY: "lanatax_api_key",
  TAX_YEAR: "lanatax_tax_year",
  HISTORY: "lanatax_history_2",
} as const;

// Saved by earlier versions without everything the figures need now.
export const OLD_STORAGE_KEYS = ["lanatax_transactions", "lanatax_history"];

export const SOLSCAN_BASE = "https://solscan.io";

export const TX_TYPE_COLORS: Record<string, string> = {
  SWAP: "#3B82F6",
  TRANSFER: "#9945FF",
  NFT_SALE: "#FFD700",
  NFT_LISTING: "#FF9500",
  NFT_MINT: "#60A5FA",
  BURN: "#FF6B6B",
  STAKE_SOL: "#3B82F6",
  UNSTAKE_SOL: "#60A5FA",
  UNKNOWN: "#e5e5e5",
};

export const TAX_TYPE_LABELS: Record<string, string> = {
  BUY: "Buy",
  SELL: "Sell",
  TRANSFER_IN: "Transfer In",
  TRANSFER_OUT: "Transfer Out",
  AIRDROP: "Airdrop",
  FEE: "Fee",
  NFT_PURCHASE: "NFT Purchase",
  NFT_SALE: "NFT Sale",
  SALE_PROCEEDS: "Sale Proceeds",
  STAKE: "Stake",
  UNSTAKE: "Unstake",
  MINT: "Mint",
  BURN: "Burn",
  RENT_PAID: "Account Deposit Paid",
  RENT_RETURNED: "Account Deposit Returned",
  NO_CHANGE: "No Change",
};

// The real address of each dollar stablecoin, counted as one dollar each.
// mSOL and stSOL are left out on purpose, they follow the price of SOL.
export const STABLECOINS: { address: string; symbol: string; name: string }[] = [
  { address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin" },
  { address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether USD" },
  { address: "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX", symbol: "USDH", name: "USDH Hubble Stablecoin" },
  { address: "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", symbol: "USD1", name: "World Liberty Financial USD" },
];
