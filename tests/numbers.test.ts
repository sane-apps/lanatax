// Every wallet, token and transaction here is made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PublicKey } from "@solana/web3.js";
import Papa from "papaparse";
import { generateCsv } from "../src/lib/csv";
import { transactionsIn } from "../src/lib/history";
import { readFileSync } from "node:fs";
import { estimateMissingDates, fetchAllTransactions, fetchFailedTransactions, slim } from "../src/lib/helius";
import { decimalString } from "../src/lib/movements";
import { getSOLPrice, readPriceFile } from "../src/lib/prices";
import { mapTransactionsToTaxEvents } from "../src/lib/tax-mapper";
import { assetName } from "../src/lib/tokens";
import { sumTrades, totalText } from "../src/lib/totals";
import type { AccountData, HeliusTransaction, TaxEvent } from "../src/lib/types";
import { formatAmount } from "../src/lib/utils";

const ME = "MeMeMeMeMeMeMeMeMeMeMeMeMeMeMeMe";
const OTHER = "ThemThemThemThemThemThemThemThem";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const COIN = "CoinCoinCoinCoinCoinCoinCoinCoin";
const NFT = "NftNftNftNftNftNftNftNftNftNftNf";
const DAY = Date.UTC(2025, 5, 1) / 1000;
const prices = new Map([["2025-06-01", 100]]);
const RENT = 2039280;

const sol = (account: string, change: number): AccountData => ({
  account,
  nativeBalanceChange: change,
  tokenBalanceChanges: [],
});
const token = (owner: string, mint: string, amount: string, decimals = 6, rent = 0): AccountData => ({
  account: `${owner.slice(0, 4)}-${mint.slice(0, 4)}`,
  nativeBalanceChange: rent,
  tokenBalanceChanges: [
    {
      userAccount: owner,
      tokenAccount: `${owner.slice(0, 4)}-${mint.slice(0, 4)}`,
      mint,
      rawTokenAmount: { tokenAmount: amount, decimals },
    },
  ],
});

let count = 0;
function tx(accountData: AccountData[], more: Partial<HeliusTransaction> = {}): HeliusTransaction {
  count++;
  return {
    signature: `FAKE${count}`,
    description: "",
    type: "TRANSFER",
    source: "",
    fee: 5000,
    feePayer: ME,
    slot: count,
    timestamp: DAY + count,
    // Stands in for the feed: the wallet pays every account that gains, unless a test says otherwise.
    nativeTransfers: accountData
      .filter((a) => a.account !== ME && a.nativeBalanceChange > 0)
      .map((a) => ({ fromUserAccount: more.feePayer ?? ME, toUserAccount: a.account, amount: a.nativeBalanceChange })),
    tokenTransfers: [],
    accountData,
    transactionError: null,
    events: {},
    ...more,
  };
}

const rowsFor = (...txs: HeliusTransaction[]) => mapTransactionsToTaxEvents(txs, ME, new Map(), prices);
const brief = (rows: TaxEvent[]) => rows.map((r) => `${r.type} ${r.direction} ${r.amount} ${r.asset}`);
function csvRows(events: TaxEvent[]) {
  const table = generateCsv(events).split("\n").filter((line) => !line.startsWith("#")).join("\n").trim();
  return Papa.parse<Record<string, string>>(table, { header: true }).data;
}

test("other people's transfers in the same transaction are not this wallet's", () => {
  const crowd = Array.from({ length: 50 }, (_, i) => sol(`Stranger${i}`, 1000 * (i + 1)));
  const rows = rowsFor(
    tx([...crowd, token(OTHER, COIN, "-900"), token("Stranger1", COIN, "899"), token(ME, COIN, "1")], {
      feePayer: OTHER,
    })
  );
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].direction, rows[0].amount, rows[0].assetAddress], ["In", "0.000001", COIN]);
});

test("addresses that differ only in capitals are different wallets", () => {
  const rows = rowsFor(tx([sol(ME.toLowerCase(), 5_000_000_000)], { feePayer: ME.toLowerCase() }));
  assert.deepEqual(rows.map((r) => r.type), ["NO_CHANGE"]);
});

test("the fee is one row, only when this wallet paid it", () => {
  const paid = rowsFor(tx([sol(ME, -1_000_005_000), sol(OTHER, 1_000_000_000)]));
  assert.deepEqual(brief(paid), ["TRANSFER_OUT Out 1 SOL", "FEE Out 0.000005 SOL"]);
  const notPaid = rowsFor(tx([sol(ME, 1_000_000_000), sol(OTHER, -1_000_005_000)], { feePayer: OTHER }));
  assert.deepEqual(brief(notPaid), ["TRANSFER_IN In 1 SOL"]);
  assert.ok(!Object.keys(csvRows(paid)[0]).some((column) => column.includes("Fee")));
});

test("wrapped SOL and SOL are one asset, and wrapping is not a trade", () => {
  const wrap = tx([sol(ME, -(1_000_000_000 + RENT + 5000)), token(ME, WSOL, "1000000000", 9, 1_000_000_000 + RENT)]);
  const unwrap = tx([sol(ME, 1_000_000_000 + RENT - 5000), token(ME, WSOL, "-1000000000", 9, -1_000_000_000 - RENT)]);
  assert.deepEqual(brief(rowsFor(wrap, unwrap)), [
    "RENT_PAID Out 0.00203928 SOL",
    "FEE Out 0.000005 SOL",
    "RENT_RETURNED In 0.00203928 SOL",
    "FEE Out 0.000005 SOL",
  ]);
});

test("a trade is priced by its dollar side and the account deposit is kept out", () => {
  const buy = rowsFor(
    tx([sol(ME, -(2_000_000_000 + RENT + 5000)), token(ME, COIN, "500000000", 6, RENT)], { type: "SWAP" })
  );
  assert.deepEqual(brief(buy).slice(0, 2), ["SELL Out 2 SOL", `BUY In 500 ${buy[1].asset}`]);
  assert.deepEqual([buy[0].proceedsUsd, buy[0].purchaseCostUsd], [200, null]);
  assert.deepEqual([buy[1].proceedsUsd, buy[1].purchaseCostUsd], [null, 200]);

  // SOL is 100 that day, but these 2 SOL really sold for 195 dollars.
  const sell = rowsFor(tx([sol(ME, -2_000_005_000), token(ME, USDC, "195000000")], { type: "SWAP" }));
  assert.deepEqual([sell[0].proceedsUsd, sell[1].purchaseCostUsd], [195, 195]);
});

test("the value of a trade is not counted once for every asset received", () => {
  const rows = rowsFor(
    tx([sol(ME, -5000), token(ME, USDC, "-100000000"), token(ME, COIN, "5"), token(ME, "OtherCoinOtherCoinOtherCoinOther", "7")], {
      type: "SWAP",
    })
  );
  assert.deepEqual(rows.filter((r) => r.type === "BUY").map((r) => r.purchaseCostUsd), [null, null]);
  assert.equal(rows.find((r) => r.type === "SELL")?.proceedsUsd, 100);
});

test("transfers get a value but no cost basis or proceeds", () => {
  const [row] = rowsFor(tx([sol(ME, 1_000_000_000)], { feePayer: OTHER }));
  assert.deepEqual([row.purchaseCostUsd, row.proceedsUsd, row.valueUsd], [null, null, 100]);
});

test("an NFT sold from an account the marketplace controls still leaves the wallet", () => {
  const nft = { seller: ME, buyer: OTHER, amount: 3_000_000_000, nfts: [] };
  const bought = tx([sol(ME, -1_000_005_000), token(ME, NFT, "1", 0)], { type: "NFT_SALE" });
  const leaving = token(ME, NFT, "-1", 0);
  leaving.tokenBalanceChanges[0].userAccount = "MarketplaceMarketplaceMarketplace";
  const sold = tx([sol(ME, 3_000_000_000), leaving], { type: "NFT_SALE", feePayer: OTHER, events: { nft } });
  const rows = rowsFor(bought, sold);
  assert.deepEqual(rows.map((r) => r.type), ["SELL", "NFT_PURCHASE", "FEE", "BUY", "NFT_SALE"]);
  assert.equal(rows[1].purchaseCostUsd, 100);
  assert.equal(rows[4].proceedsUsd, 300);
});

test("compressed NFTs are counted in, and out when burned", () => {
  const event = { assetId: NFT, oldLeafOwner: null, oldLeafDelegate: null, newLeafOwner: null, metadata: null };
  const minted = tx([], {
    type: "COMPRESSED_NFT_MINT",
    feePayer: OTHER,
    events: { compressed: [{ ...event, type: "COMPRESSED_NFT_MINT", newLeafOwner: ME, metadata: { name: "Slug" } }] },
  });
  const burned = tx([], {
    type: "COMPRESSED_NFT_BURN",
    feePayer: OTHER,
    events: { compressed: [{ ...event, type: "COMPRESSED_NFT_BURN", oldLeafDelegate: OTHER }] },
  });
  const rows = rowsFor(minted, burned);
  assert.deepEqual(rows.map((r) => `${r.type} ${r.direction} ${r.amount}`), ["AIRDROP In 1", "BURN Out 1"]);
  assert.equal(rows[0].asset, "Slug");
});

test("every transaction has a row, even one that changed nothing or failed", () => {
  const nothing = tx([], { feePayer: OTHER, type: "NFT_SALE" });
  const failed = tx([sol(ME, -5000)], { type: "FAILED", description: "Failed transaction" });
  const rows = rowsFor(nothing, failed);
  assert.deepEqual(rows.map((r) => r.txSignature), [nothing.signature, failed.signature]);
  assert.deepEqual(brief(rows), ["NO_CHANGE  0 ", "FEE Out 0.000005 SOL"]);
  assert.equal(rows[1].description, "Network fee: Failed transaction");
});

const burnTransfer = [{ fromUserAccount: ME, toUserAccount: "", mint: NFT, tokenStandard: "NonFungible" }];

test("SOL given back for burning an NFT is a refund, not a sale", () => {
  const rows = rowsFor(
    tx([sol(ME, 10_000_000 - 5000), token(ME, NFT, "-1", 0)], { type: "UNKNOWN", tokenTransfers: burnTransfer })
  );
  assert.deepEqual(rows.map((r) => `${r.type} ${r.amount}`), ["BURN 1", "RENT_RETURNED 0.01", "FEE 0.000005"]);
  assert.ok(rows.every((r) => r.proceedsUsd == null && r.purchaseCostUsd == null));
});

test("a listing deposit that comes back is not part of the sale price", () => {
  const nft = { seller: ME, buyer: OTHER, amount: 500_000_000, nfts: [] };
  const listed = tx([sol(ME, -2_239_160), sol("Listing", 2_234_160)], { type: "NFT_LISTING" });
  // The buyer opens an account of their own in the same transaction.
  const sold = tx([sol(ME, 502_234_160), sol("Listing", -2_234_160), sol("BuyerAccount", RENT), token(ME, NFT, "-1", 0)], {
    type: "NFT_SALE",
    feePayer: OTHER,
    events: { nft },
    nativeTransfers: [{ fromUserAccount: OTHER, toUserAccount: ME, amount: 500_000_000 }],
  });
  const rows = rowsFor(listed, sold);
  assert.deepEqual(rows.map((r) => `${r.type} ${r.amount}`), [
    "RENT_PAID 0.00223416", "FEE 0.000005", "BUY 0.5", "NFT_SALE 1", "RENT_RETURNED 0.00223416",
  ]);
  assert.equal(rows[3].proceedsUsd, 50);
});

test("a payment, a stake or somebody else's deposit is not this wallet's deposit", () => {
  const paid = tx([sol(ME, -5_005_000), sol("Friend", 5_000_000)], { source: "SYSTEM_PROGRAM" });
  const friendSpends = tx([sol("Friend", -5_000_000)], { feePayer: "Friend" });
  assert.deepEqual(brief(rowsFor(paid, friendSpends)).slice(0, 1), ["TRANSFER_OUT Out 0.005 SOL"]);

  const stake = tx([sol(ME, -10_005_000), sol("Stake", 10_000_000)], { type: "STAKE_SOL", source: "STAKE_PROGRAM" });
  const unstake = tx([sol(ME, 9_995_000), sol("Stake", -10_000_000)], { type: "WITHDRAW", source: "STAKE_PROGRAM" });
  assert.deepEqual(brief(rowsFor(stake, unstake)).filter((r) => !r.startsWith("FEE")), [
    "STAKE Out 0.01 SOL", "UNSTAKE In 0.01 SOL",
  ]);

  const bid = tx([sol(ME, -1_000_005_000), sol("Escrow", 1_000_000_000), sol("Bid", 1_795_680)], {
    type: "NFT_BID",
    nativeTransfers: [
      { fromUserAccount: ME, toUserAccount: "Escrow", amount: 1_000_000_000 },
      { fromUserAccount: "Market", toUserAccount: "Bid", amount: 1_795_680 },
    ],
  });
  const ended = tx([sol("Bid", -1_795_680)], { type: "NFT_SALE", feePayer: OTHER });
  assert.equal(brief(rowsFor(bid, ended))[0], "TRANSFER_OUT Out 1 SOL");
});

test("tokens sold out of a marketplace listing show their proceeds", () => {
  const rows = rowsFor(tx([sol(ME, 35_672_000)], { type: "CLOSE_ITEM", feePayer: OTHER }));
  assert.deepEqual([rows[0].type, rows[0].proceedsUsd?.toFixed(4)], ["SALE_PROCEEDS", "3.5672"]);
});

test("an NFT won with an earlier bid is a purchase at the sale price", () => {
  const nft = { seller: OTHER, buyer: ME, amount: 400_000_000, nfts: [] };
  const [row] = rowsFor(tx([token(ME, NFT, "1", 0)], { type: "NFT_SALE", feePayer: OTHER, events: { nft } }));
  assert.deepEqual([row.type, row.purchaseCostUsd, row.flag], ["NFT_PURCHASE", 40, ""]);
});

test("closing a marketplace listing by buying it is a trade", () => {
  const rows = rowsFor(tx([sol(ME, -100_005_000), token(ME, COIN, "11", 0)], { type: "CLOSE_ITEM" }));
  assert.deepEqual(rows.map((r) => r.type), ["SELL", "BUY", "FEE"]);
  assert.equal(rows[1].purchaseCostUsd, 10);
});

test("creating a token is not buying one", () => {
  const rows = rowsFor(tx([sol(ME, -27_005_000), token(ME, COIN, "1000000")], { type: "TOKEN_MINT" }));
  assert.deepEqual(rows.map((r) => r.type), ["TRANSFER_OUT", "MINT", "FEE"]);
  assert.equal(rows[1].purchaseCostUsd, null);
});

test("many tiny fees keep enough digits to add up", () => {
  const [row] = csvRows(rowsFor(tx([sol(ME, -5000)])));
  assert.equal(row["Value (USD)"], "0.0005");
  const [big] = csvRows([{ ...rowsFor(tx([sol(ME, -5000)]))[0], valueUsd: 20.235 }]);
  assert.equal(big["Value (USD)"], "20.24");
});

test("a transaction the chain has no time for is estimated and says so", () => {
  const [early] = estimateMissingDates([tx([sol(ME, 5_000_000_000)], { feePayer: OTHER, slot: 34_717_827, timestamp: 0 })]);
  const [row] = csvRows(rowsFor(early));
  assert.match(row["Date (UTC)"], /^2020-0[89]-/);
  assert.match(row.Description, /^Date estimated/);
});

test("spam and dust are marked and stay in the export", () => {
  const spam = tx([token(ME, COIN, "1000000")], { feePayer: OTHER });
  const dust = tx([sol(ME, 1)], { feePayer: OTHER });
  const real = tx([sol(ME, 1_000_000_000)], { feePayer: OTHER });
  assert.deepEqual(csvRows(rowsFor(spam, dust, real)).map((r) => r.Flag), ["Possible spam", "Dust", ""]);
  // The same coin is not spam for a wallet that trades it.
  const traded = tx([sol(ME, -5000), token(ME, COIN, "-5")]);
  assert.equal(rowsFor(spam, traded)[0].flag, "");
});

test("amounts are plain, exact digits with the full address beside the name", () => {
  assert.equal(decimalString(BigInt(1), 9), "0.000000001");
  assert.equal(decimalString(BigInt("-123456789012345678901"), 9), "123456789012.345678901");
  assert.equal(decimalString(BigInt(1500000), 6), "1.5");
  assert.equal(decimalString(BigInt(7), 0), "7");
  const [row] = csvRows(rowsFor(tx([token(ME, USDC, "1")], { feePayer: OTHER })));
  assert.deepEqual([row.Asset, row["Asset Address"], row.Amount], ["USDC", USDC, "0.000001"]);
});

test("a copycat token cannot pass for the real one, or run as a formula", () => {
  const names = new Map([
    [COIN, { address: COIN, symbol: "USDC", name: "USD Coin" }],
    [NFT, { address: NFT, symbol: '=HYPERLINK("x")', name: "" }],
  ]);
  assert.equal(assetName(COIN, names), "USDC (not the real USDC)");
  const events = mapTransactionsToTaxEvents([tx([token(ME, NFT, "10")])], ME, names);
  assert.match(generateCsv(events), /'=HYPERLINK/);

  const named = (symbol: string) => assetName(COIN, new Map([[COIN, { address: COIN, symbol, name: "" }]]));
  // A line break, a Cyrillic letter, a hidden character, a dollar sign, another real one.
  for (const fake of ["USDC\n", "USD\u0421", "US\u200bDC", "$usdc", "USD1", "S0L", "ＵＳＤＣ", "SoI", "SoIana", "USDl", "USD|", "USDC\u3164"]) {
    assert.match(named(fake), /\(not the real (USDC|USD1|SOL)\)$/, JSON.stringify(fake));
  }
  assert.equal(named("Bonk"), "Bonk");
  const broken = { ...events[0], asset: "=1+1\n2", description: "=1+1\n2" };
  const [row] = csvRows([broken]);
  assert.deepEqual([row.Asset, row.Description], ["'=1+1\n2", "'=1+1 2"]);
});

test("tiny amounts stay readable on screen", () => {
  assert.equal(formatAmount("0.000000001"), "0.000000001");
  assert.equal(formatAmount("0.00012345"), "0.00012");
  assert.equal(formatAmount("1234567.891234"), "1,234,567.8912");
  assert.equal(formatAmount("5"), "5");
});

test("opening balance plus every row equals the closing balance", () => {
  const txs = [
    tx([sol(ME, 10_000_000_000)], { feePayer: OTHER }),
    tx([sol(ME, -(2_000_000_000 + RENT + 5000)), token(ME, COIN, "777", 3, RENT)], { type: "SWAP" }),
    tx([sol(ME, -(1_000_000_000 + RENT + 5000)), token(ME, WSOL, "1000000000", 9, 1_000_000_000 + RENT)]),
    tx([sol(ME, -5000), token(ME, WSOL, "-400000000", 9, -400_000_000), token(ME, USDC, "40000000")], { type: "SWAP" }),
    tx([sol(ME, RENT - 5000), token(ME, COIN, "-777", 3, -RENT)], { type: "BURN" }),
    tx([sol(ME, -7000)], { type: "FAILED", fee: 7000 }),
  ];
  const total = (asset: string, decimals: number) =>
    csvRows(rowsFor(...txs))
      .filter((r) => r["Asset Address"] === asset)
      .reduce((sum, r) => {
        const [whole, fraction = ""] = r.Amount.split(".");
        const raw = BigInt(whole + fraction.padEnd(decimals, "0"));
        return r.Direction === "Out" ? sum - raw : sum + raw;
      }, BigInt(0));
  const native = txs.reduce((sum, t) => sum + (t.accountData.find((a) => a.account === ME)?.nativeBalanceChange ?? 0), 0);
  assert.equal(total("", 9), BigInt(native + 600_000_000)); // 0.6 SOL is still wrapped
  assert.equal(total(COIN, 3), BigInt(0));
  assert.equal(total(USDC, 6), BigInt(40_000_000));
});

test("the history is read to an empty page and includes failed transactions' fees", async () => {
  const pages = [[tx([sol(ME, 1)]), tx([sol(ME, 2)])], [tx([sol(ME, 3)])], []];
  const asked: URL[] = [];
  const realFetch = globalThis.fetch;
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((run: () => void) => realTimeout(run, 0)) as typeof setTimeout;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (!init?.body) {
      asked.push(new URL(url));
      return Response.json(pages[asked.length - 1]);
    }
    const { method, params } = JSON.parse(String(init.body));
    if (method === "getSignaturesForAddress") {
      return Response.json({
        result: params[1].before ? [] : [{ signature: "OK", err: null }, { signature: "BAD1", err: {} }, { signature: "BAD2", err: {} }],
      });
    }
    return Response.json({
      result: {
        slot: 1,
        blockTime: DAY,
        meta: { fee: 6000, preBalances: [10000], postBalances: [4000] },
        transaction: { message: { accountKeys: [params[0] === "BAD1" ? ME : OTHER] } },
      },
    });
  }) as typeof fetch;
  try {
    const history = await fetchAllTransactions(ME, "fake-key");
    assert.equal(history.length, 3);
    assert.equal(asked[0].searchParams.get("token-accounts"), "balanceChanged");
    assert.equal(asked[1].searchParams.get("before-signature"), pages[0][1].signature);
    const failed = await fetchFailedTransactions(ME, "fake-key");
    assert.deepEqual(failed.map((t) => t.signature), ["BAD1"]);
    assert.deepEqual(brief(rowsFor(...failed)), ["FEE Out 0.000006 SOL"]);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.setTimeout = realTimeout;
  }
});

test("a 2021 record without account owners still finds this wallet's tokens", () => {
  // Public, well-known addresses: the owner is worked out from the wallet and the token.
  const wallet = "So11111111111111111111111111111111111111112";
  const change = (tokenAccount: string, amount: string): AccountData => ({
    account: tokenAccount,
    nativeBalanceChange: 0,
    tokenBalanceChanges: [
      { userAccount: "", tokenAccount, mint: USDC, rawTokenAmount: { tokenAmount: amount, decimals: 6 } },
    ],
  });
  const mine = PublicKey.findProgramAddressSync(
    [wallet, "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", USDC].map((a) => new PublicKey(a).toBuffer()),
    new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
  )[0].toBase58();
  const swap = slim(
    tx([sol(wallet, -1_000_005_000), change(mine, "100000000"), change("someone-else", "-100000000")], {
      type: "SWAP",
      feePayer: wallet,
    }),
    wallet
  );
  const rows = mapTransactionsToTaxEvents([swap], wallet, new Map(), prices).filter((r) => r.type !== "FEE");
  assert.deepEqual(rows.map((r) => [r.type, r.asset, r.direction, r.amount]), [
    ["SELL", "SOL", "Out", "1"],
    ["BUY", "USDC", "In", "100"],
  ]);
});

test("a trade on a day without a price is N/A, counted, and marks the totals incomplete", () => {
  const buy = () => tx([sol(ME, -1_000_005_000), token(ME, COIN, "5000000")], { type: "SWAP" });
  const priced = buy();
  const later = { ...buy(), timestamp: DAY + 86_400 };
  const events = mapTransactionsToTaxEvents([priced, later], ME, new Map(), prices);
  const totals = sumTrades(events);
  assert.deepEqual([totals.paid, totals.received, totals.unpriced], [100, 100, 2]);
  const csv = generateCsv(events);
  assert.match(csv, /# INCOMPLETE TOTALS: 2 buy or sell rows have no price/);
  assert.match(csv, /Purchase Cost \(USD\)/);
  assert.doesNotMatch(csv, /Cost Basis \(USD\)/);
  const complete = generateCsv(events.filter((e) => e.date.getTime() < (DAY + 86_400) * 1000));
  assert.doesNotMatch(complete, /INCOMPLETE/);
});

test("a total whose rows have no price is N/A, never $0.00, whatever the other one has", () => {
  const swap = tx([sol(ME, -1_000_005_000), token(ME, COIN, "5000000")], { type: "SWAP" });
  const rows = mapTransactionsToTaxEvents([swap], ME, new Map(), prices);
  const sale = rows.find((e) => e.type === "SELL")!;
  const purchase = rows.find((e) => e.type === "BUY")!;
  const show = (events: typeof rows, partLoaded = false) => {
    const totals = sumTrades(events);
    return [totalText(totals, "paid", partLoaded), totalText(totals, "received", partLoaded)];
  };
  assert.deepEqual(show([sale, { ...purchase, purchaseCostUsd: null, unpriced: "paid" }]), ["N/A", "$100.00"]);
  assert.deepEqual(show([{ ...sale, proceedsUsd: null, unpriced: "received" }]), ["$0.00", "N/A"]);
  assert.deepEqual(show([sale], true), ["N/A", "$100.00"]);
  assert.deepEqual(show([sale]), ["$0.00", "$100.00"]);
  const noPrice = mapTransactionsToTaxEvents([{ ...swap, timestamp: DAY + 86_400 }], ME, new Map(), prices);
  assert.deepEqual(noPrice.filter((e) => e.unpriced).map((e) => [e.type, e.unpriced]), [["SELL", "received"], ["BUY", "paid"]]);
});

test("the price file gives each day its own close and never a neighbour's", () => {
  const map = readPriceFile({ start: "2024-02-28", prices: [10, null, 12] });
  const at = (iso: string) => getSOLPrice(map, Date.parse(iso) / 1000);
  assert.equal(at("2024-02-28T23:59:59Z"), 10);
  assert.equal(at("2024-02-29T00:00:00Z"), null);
  assert.equal(at("2024-03-01T12:00:00Z"), 12);
  assert.equal(at("2024-03-02T00:00:00Z"), null);
});

test("yearly CSV purchases and sales reconcile across UTC midnight, gaps and row rounding", () => {
  const closes = readPriceFile(JSON.parse(readFileSync("public/sol-prices.json", "utf8")));
  const swap = (date: string, sign = 1) =>
    tx([sol(ME, -sign * 1e9 - 5000), token(ME, COIN, String(sign * 1000000))],
      { type: "SWAP", timestamp: Date.parse(date) / 1000 });
  const transactions = [
    swap("2026-01-01T00:00:00Z", -1),
    swap("2025-12-31T23:59:59Z"),
    swap("2025-05-04T03:00:00Z"),
    swap("2025-01-19T12:00:00Z"),
    swap("2025-01-01T00:00:01Z"),
    swap("2025-01-01T00:00:00Z", -1),
    swap("2024-12-31T23:59:59Z"),
  ];
  const history = { transactions, wallet: ME, complete: true, missingFailedFees: false };
  const check = (choice: number | "all", expected: number, missing: number) => {
    const events = mapTransactionsToTaxEvents(transactionsIn(history, choice), ME, new Map(), closes, transactions);
    const rows = csvRows(events);
    const totals = sumTrades(events);
    for (const column of ["Purchase Cost (USD)", "Proceeds (USD)"]) {
      const cents = rows.reduce((n, r) => n + (r[column] === "N/A" ? 0 : Math.round(Number(r[column]) * 100)), 0);
      assert.equal(cents / 100, expected);
    }
    assert.deepEqual([totals.paid, totals.received, totals.unpriced], [expected, expected, missing]);
    assert.ok(rows.filter((r) => r.Type === "SELL").every((r) => r["Purchase Cost (USD)"] === "N/A"));
    assert.ok(rows.filter((r) => r.Type === "BUY").every((r) => r["Proceeds (USD)"] === "N/A"));
    return rows;
  };
  const years = [...check(2024, 188.91, 0), ...check(2025, 512.11, 4), ...check(2026, 126.82, 0)];
  assert.deepEqual(years, check("all", 827.84, 4));
});

test("a fee taken out of a burn refund is its own payment", () => {
  const burn = tx([sol(ME, 9_995_000), token(ME, NFT, "-1", 0), sol("service", 509_600)], {
    type: "BURN",
    nativeTransfers: [{ fromUserAccount: ME, toUserAccount: "service", amount: 509_600 }],
    tokenTransfers: [{ fromUserAccount: ME, toUserAccount: "", mint: NFT, tokenStandard: "NonFungible" }],
  });
  const rows = mapTransactionsToTaxEvents([burn], ME, new Map(), prices);
  assert.deepEqual(rows.filter((r) => r.asset === "SOL").map((r) => [r.type, r.direction, r.amount]), [
    ["TRANSFER_OUT", "Out", "0.0005096"],
    ["RENT_RETURNED", "In", "0.0105096"],
    ["FEE", "Out", "0.000005"],
  ]);
});

test("a deposit somebody else paid for this wallet's account is not charged to it", () => {
  const sent = tx([sol(ME, -1_005_000), token(ME, COIN, "12", 2, RENT), sol("third", 1_000_000)], {
    nativeTransfers: [
      { fromUserAccount: OTHER, toUserAccount: `${ME.slice(0, 4)}-${COIN.slice(0, 4)}`, amount: RENT },
      { fromUserAccount: ME, toUserAccount: "third", amount: 1_000_000 },
    ],
  });
  const rows = mapTransactionsToTaxEvents([sent], ME, new Map(), prices).filter((r) => r.asset === "SOL");
  assert.deepEqual(rows.map((r) => [r.direction, r.amount]), [["Out", "0.001"], ["Out", "0.000005"]]);
});

test("a change with no owner named does not count before the account was this wallet's", () => {
  const unnamed = token("", COIN, "12", 2);
  unnamed.account = unnamed.tokenBalanceChanges[0].tokenAccount = "aux";
  const named = token(ME, COIN, "5", 2);
  named.account = named.tokenBalanceChanges[0].tokenAccount = "aux";
  const history = [
    tx([unnamed], { feePayer: OTHER }),
    tx([named], { feePayer: OTHER }),
    tx([unnamed], { feePayer: OTHER }),
  ].map((t) => slim(t, ME));
  const rows = mapTransactionsToTaxEvents(history, ME, new Map(), prices);
  assert.deepEqual(rows.map((r) => r.amount), ["0", "0.05", "0.12"]);
});
