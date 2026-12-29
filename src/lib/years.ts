// Tax years are calendar years in UTC. Everything here takes "now" as an
// argument so the list moves on by itself and can be tested.

export const FIRST_YEAR = 2020; // Solana's first year
const RECENT_YEARS = 4;

export type YearChoice = number | "all";

export function yearOf(timestamp: number): number {
  return new Date(timestamp * 1000).getUTCFullYear();
}

/** First second of the year, UTC. */
export function yearStart(year: number): number {
  return Date.UTC(year, 0, 1) / 1000;
}

/** First second of the next year, UTC. Not part of this year. */
export function yearEnd(year: number): number {
  return yearStart(year + 1);
}

/** The year people are filing for: the last one that has ended. */
export function defaultTaxYear(now: Date): number {
  return now.getUTCFullYear() - 1;
}

/** Every year from this one back to Solana's first, newest first. */
export function allYears(now: Date): number[] {
  const years: number[] = [];
  for (let y = now.getUTCFullYear(); y >= FIRST_YEAR; y--) years.push(y);
  return years;
}

export function pickerYears(now: Date): { recent: number[]; earlier: number[] } {
  const years = allYears(now);
  return { recent: years.slice(0, RECENT_YEARS), earlier: years.slice(RECENT_YEARS) };
}

export function choiceLabel(choice: YearChoice, now: Date): string {
  if (choice === "all") return "All years";
  return choice === now.getUTCFullYear() ? `${choice} so far` : String(choice);
}

export function yearsIn(choice: YearChoice, now: Date): number[] {
  return choice === "all" ? allYears(now) : [choice];
}

/** "2026, 2024–2020" from a newest-first list. */
export function formatYearList(years: number[]): string {
  const runs: number[][] = [];
  for (const y of years) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === y + 1) run.push(y);
    else runs.push([y]);
  }
  return runs
    .map((r) => (r.length > 2 ? `${r[0]}–${r[r.length - 1]}` : r.join(", ")))
    .join(", ");
}

// A saved choice only counts during the filing season it was made in, so a
// visitor who picked 2025 last spring starts on 2026 once that year has ended.
export function saveChoice(choice: YearChoice, now: Date): string {
  return JSON.stringify({ choice, season: defaultTaxYear(now) });
}

// The site before the year tabs saved a bare year, and only in this season.
const OLD_YEAR_SEASON = 2025;

/** The year picked on the site before the year tabs, in today's form, or null. */
export function oldChoice(raw: string | null): string | null {
  const choice = Number(raw);
  if (!Number.isInteger(choice) || choice < FIRST_YEAR || choice > OLD_YEAR_SEASON + 1) return null;
  return JSON.stringify({ choice, season: OLD_YEAR_SEASON });
}

export function readChoice(raw: string | null, now: Date): YearChoice {
  const fallback = defaultTaxYear(now);
  try {
    const { choice, season } = JSON.parse(raw ?? "");
    if (season !== fallback) return fallback;
    if (choice === "all" || allYears(now).includes(choice)) return choice;
  } catch {
    // nothing usable was saved
  }
  return fallback;
}
