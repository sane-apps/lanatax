export const HELIUS_API_BASE = "https://api.helius.xyz/v0";
export const HELIUS_RPC_BASE = "https://mainnet.helius-rpc.com";
export const HELIUS_PAGE_LIMIT = 100;

export const STORAGE_KEYS = {
  WALLET: "lanatax_wallet",
  API_KEY: "lanatax_api_key",
  YEAR_CHOICE: "lanatax_year_choice",
  HISTORY: "lanatax_history_3",
} as const;

/** Saved by earlier versions. */
export const OLD_STORAGE_KEYS = {
  TAX_YEAR: "lanatax_tax_year",
  // Without everything the figures need now, so it has to be loaded again.
  HISTORY: "lanatax_history",
  UNUSED: ["lanatax_transactions", "lanatax_history_2"],
} as const;

export const SOLSCAN_BASE = "https://solscan.io";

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
