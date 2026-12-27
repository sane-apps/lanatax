// Helius Enhanced Transaction types
export interface HeliusTransaction {
  signature: string;
  description: string;
  type: HeliusTransactionType;
  source: string;
  fee: number;
  feePayer: string;
  slot: number;
  timestamp: number;
  /** The chain kept no time for its first months, so this one is worked out. */
  dateEstimated?: boolean;
  nativeTransfers: NativeTransfer[];
  tokenTransfers: TokenTransfer[];
  accountData: AccountData[];
  transactionError: string | null;
  events: TransactionEvents;
}

export type HeliusTransactionType =
  | "SWAP"
  | "TRANSFER"
  | "NFT_SALE"
  | "NFT_LISTING"
  | "NFT_CANCEL_LISTING"
  | "NFT_BID"
  | "NFT_BID_CANCELLED"
  | "NFT_MINT"
  | "BURN"
  | "BURN_NFT"
  | "STAKE_SOL"
  | "UNSTAKE_SOL"
  | "COMPRESSED_NFT_MINT"
  | "FAILED"
  | "UNKNOWN"
  | (string & {});

export interface NativeTransfer {
  fromUserAccount: string;
  toUserAccount: string;
  amount: number;
}

export interface TokenTransfer {
  fromUserAccount: string | null;
  toUserAccount: string | null;
  fromTokenAccount?: string;
  toTokenAccount?: string;
  mint: string;
  tokenStandard: string;
}

export interface AccountData {
  account: string;
  nativeBalanceChange: number;
  tokenBalanceChanges: TokenBalanceChange[];
}

export interface TokenBalanceChange {
  userAccount: string;
  tokenAccount: string;
  rawTokenAmount: {
    tokenAmount: string;
    decimals: number;
  };
  mint: string;
}

export interface TransactionEvents {
  nft?: NftEvent;
  compressed?: CompressedNftEvent[];
}

export interface CompressedNftEvent {
  type: string;
  assetId: string;
  newLeafOwner: string | null;
  oldLeafOwner: string | null;
  oldLeafDelegate: string | null;
  metadata: { name?: string } | null;
}

export interface NftEvent {
  seller: string;
  buyer: string;
  amount: number;
  nfts: { mint: string; tokenStandard: string }[];
}

// Tax event types
export type TaxEventType =
  | "BUY"
  | "SELL"
  | "TRANSFER_IN"
  | "TRANSFER_OUT"
  | "AIRDROP"
  | "FEE"
  | "NFT_PURCHASE"
  | "NFT_SALE"
  | "SALE_PROCEEDS"
  | "STAKE"
  | "UNSTAKE"
  | "MINT"
  | "BURN"
  | "RENT_PAID"
  | "RENT_RETURNED"
  | "NO_CHANGE";

export interface TaxEvent {
  date: Date;
  type: TaxEventType;
  /** Blank when nothing moved. */
  direction: "In" | "Out" | "";
  asset: string;
  /** Full token address. Blank for SOL. */
  assetAddress: string;
  /** Plain decimal digits, always positive. */
  amount: string;
  /** What was paid for an asset bought in a trade. */
  /** What was paid for the units bought in this row. Not matched to later sales. */
  purchaseCostUsd: number | null;
  /** What was received for an asset sold in a trade. */
  proceedsUsd: number | null;
  /** Estimated market value that day, for any row that can be priced. */
  valueUsd: number | null;
  /** Why the row may be ignored, or blank. */
  flag: string;
  /** A buy or sell whose dollar amount is unknown, so totals leave it out. */
  unpriced: boolean;
  txSignature: string;
  description: string;
}

// Token metadata
export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  isNft?: boolean;
  /** Has a market price, so it is not an unknown token. */
  priced?: boolean;
}

// Fetch state
export type FetchStatus = "idle" | "loading" | "success" | "error" | "cancelled";

/** What was loaded, kept with the wallet it belongs to. */
export interface WalletHistory {
  wallet: string;
  transactions: HeliusTransaction[];
  /** The fees of failed transactions could not be read. */
  missingFailedFees: boolean;
}

export interface FetchState extends WalletHistory {
  status: FetchStatus;
  error: string | null;
  progress: {
    loaded: number;
    currentPage: number;
    failed?: { done: number; total: number };
  };
}
