// Set this at build time once the release date is known. An undated preview
// must not imply the fix has already shipped on a specific day.
export function exportNotice(now: Date, release = process.env.NEXT_PUBLIC_EXPORT_RELEASE_DATE) {
  const today = now.toISOString().slice(0, 10);
  if (today > "2027-04-30") return null;
  if (!release) return "Have an older CSV? Download it again for corrected SOL prices.";
  const date = new Date(release);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== release) return null;
  if (today < release) return null;
  const label = date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
  return `Downloaded a CSV before ${label}? Download it again for corrected SOL prices.`;
}
