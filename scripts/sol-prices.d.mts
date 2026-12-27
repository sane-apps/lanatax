export function tradesIn(transactions: unknown[], end: number): { price: number; before: number }[];
export function closeOf(trades: { price: number; before: number }[]): number | null;
