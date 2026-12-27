import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

/** Text written by strangers, without hidden characters or line breaks. */
export function cleanText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, " ").replace(/[\p{C}\p{Default_Ignorable_Code_Point}]/gu, "").trim();
}

/** Shortens a plain decimal string for the screen without hiding tiny amounts. */
export function formatAmount(amount: string): string {
  const [whole, fraction = ""] = amount.split(".");
  // Four decimals, or enough to show the first digits of something smaller.
  const firstDigit = fraction.search(/[1-9]/);
  const keep = whole === "0" && firstDigit >= 3 ? firstDigit + 2 : 4;
  const shown = fraction.slice(0, keep).replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  return shown ? `${grouped}.${shown}` : grouped;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Dates are always shown in UTC, the same clock that decides the tax year.
export function formatDateShort(timestamp: number): string {
  const d = new Date(timestamp * 1000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

export function formatDate(timestamp: number): string {
  return `${formatDateShort(timestamp)} ${new Date(timestamp * 1000).toISOString().slice(11, 16)} UTC`;
}

export function monthKey(timestamp: number): string {
  return new Date(timestamp * 1000).toISOString().slice(0, 7);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function isValidBase58(str: string): boolean {
  const base58Regex = /^[1-9A-HJ-NP-Za-km-z]+$/;
  return base58Regex.test(str) && str.length >= 32 && str.length <= 44;
}

export function isValidHeliusKey(key: string): boolean {
  return key.length > 10 && /^[a-f0-9-]+$/i.test(key);
}
