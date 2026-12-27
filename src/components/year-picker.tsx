"use client";

import { useState } from "react";
import { Calendar, Check, ChevronDown, ChevronUp } from "lucide-react";
import { choiceLabel, formatYearList, pickerYears, type YearChoice } from "@/lib/years";

interface YearPickerProps {
  choice: YearChoice | null; // null until the page is running in the browser
  now: Date;
  onChange: (choice: YearChoice) => void;
}

const CELL =
  "flex min-h-11 w-full items-center justify-center gap-1 rounded-lg px-1 text-sm font-medium whitespace-nowrap text-white transition-colors";

export function YearPicker({ choice, now, onChange }: YearPickerProps) {
  const [open, setOpen] = useState(false);
  const { recent, earlier } = pickerYears(now);
  // Never hide the year that is selected.
  const pinned = typeof choice === "number" && earlier.includes(choice);
  const showEarlier = open || pinned;

  return (
    <fieldset className="min-w-0">
      <legend className="mb-[8px] flex items-center gap-[8px] text-sm font-medium text-white">
        <Calendar className="h-4 w-4 text-[#06B6D4]" />
        Tax Year
        <span className="font-normal text-white">(Jan 1 – Dec 31, UTC)</span>
      </legend>
      {choice === null ? (
        <div className="h-[96px] sm:h-11" />
      ) : (
        <div className="grid grid-cols-3 gap-[8px] sm:grid-cols-6">
          {["all" as const, ...recent].map((c) => (
            <YearOption key={c} value={c} now={now} checked={choice === c} onChange={onChange} />
          ))}
          <button
            type="button"
            aria-expanded={showEarlier}
            aria-label={`Earlier years, ${formatYearList(earlier)}`}
            disabled={pinned}
            onClick={() => setOpen(!open)}
            className={`${CELL} bg-transparent ring-1 ring-white/15 ring-inset enabled:hover:bg-white/10`}
          >
            Earlier
            {showEarlier ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showEarlier &&
            earlier.map((c) => (
              <YearOption key={c} value={c} now={now} checked={choice === c} onChange={onChange} />
            ))}
        </div>
      )}
    </fieldset>
  );
}

function YearOption({
  value,
  now,
  checked,
  onChange,
}: {
  value: YearChoice;
  now: Date;
  checked: boolean;
  onChange: (choice: YearChoice) => void;
}) {
  return (
    <label className="relative cursor-pointer">
      <input
        type="radio"
        name="tax-year"
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="peer sr-only"
      />
      <span
        className={`${CELL} peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white ${
          checked ? "bg-[#0E7490] ring-2 ring-[#5CE8FF] ring-inset" : "bg-white/5 hover:bg-white/10"
        }`}
      >
        {checked && <Check className="h-3.5 w-3.5 shrink-0 max-sm:hidden" aria-hidden />}
        {choiceLabel(value, now)}
      </span>
    </label>
  );
}
