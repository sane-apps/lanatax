"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** False in the pre-built page, true once running in the visitor's browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
