type Trade = { price: number; before: number };
export function poolClose(pool: string, vaultOwner: string, end: number, key: string): Promise<number | null>;
export function tradesIn(transactions: unknown[], vaultOwner: string, end: number): Trade[];
export function closeOf(trades: Trade[]): number | null;
export function agreed(closes: number[], name: string): number;
export function checked(close: number, rate: number | undefined, name: string, previous?: number | null): string;
