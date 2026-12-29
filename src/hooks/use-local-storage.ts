"use client";

import { useCallback, useSyncExternalStore } from "react";
import { OLD_STORAGE_KEYS, STORAGE_KEYS } from "@/lib/constants";
import { oldChoice } from "@/lib/years";

// Used when the browser refuses to save, so that the page still works.
const unsaved = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSaved(key: string): string | null {
  try {
    return unsaved.get(key) ?? localStorage.getItem(key);
  } catch {
    return unsaved.get(key) ?? null;
  }
}

/** False when the browser could not save it. */
export function save(key: string, value: string): boolean {
  let saved = true;
  try {
    localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
    saved = false;
  }
  listeners.forEach((listener) => listener());
  return saved;
}

export function removeSaved(key: string): void {
  unsaved.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // nothing was saved
  }
  listeners.forEach((listener) => listener());
}

/** Keeps the year a returning visitor picked before the year tabs. */
export function moveOldYear(): void {
  const old = oldChoice(getSaved(OLD_STORAGE_KEYS.TAX_YEAR));
  // With the storage full, the old year stays for the next visit to find.
  if (unsaved.has(STORAGE_KEYS.YEAR_CHOICE)) return;
  if (old && getSaved(STORAGE_KEYS.YEAR_CHOICE) === null && !save(STORAGE_KEYS.YEAR_CHOICE, old)) return;
  removeSaved(OLD_STORAGE_KEYS.TAX_YEAR);
}

/**
 * A saved text. The page is built ahead of time without it, so the first paint
 * uses "" and the saved text follows at once. Reading it any earlier leaves
 * buttons looking switched off.
 */
export function useSavedString(key: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(subscribe, () => getSaved(key) ?? "", () => "");
  const setValue = useCallback((next: string) => void save(key, next), [key]);
  return [value, setValue];
}
