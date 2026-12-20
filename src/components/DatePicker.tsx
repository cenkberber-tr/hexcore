import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { localeTag, t } from "@/i18n";

/** Midnight (local time) of the day `ms` falls on. */
export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * A month calendar for picking one day (local time), weeks starting on Monday. Days after
 * `max` (default today) can't be picked.
 */
export function DatePicker({
  value,
  onChange,
  max = Date.now(),
  min,
}: {
  /** Midnight of the picked day, or null. */
  value: number | null;
  onChange: (dayStart: number) => void;
  max?: number;
  min?: number;
}) {
  const initial = new Date(value ?? max);
  const [view, setView] = useState({ year: initial.getFullYear(), month: initial.getMonth() });
  const monthFmt = useMemo(() => new Intl.DateTimeFormat(localeTag(), { month: "long", year: "numeric" }), []);
  const dayFmt = useMemo(() => new Intl.DateTimeFormat(localeTag(), { weekday: "short" }), []);
  // Monday-first weekday names (2024-01-01 was a Monday).
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => dayFmt.format(new Date(2024, 0, 1 + i))), [dayFmt]);

  const maxDay = startOfDay(max);
  const minDay = min !== undefined ? startOfDay(min) : undefined;
  const today = startOfDay(Date.now());
  const first = new Date(view.year, view.month, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(view.year, view.month, i + 1).getTime()),
  ];
  // Always six weeks, so the calendar keeps its height (and its arrows stay put) between months.
  while (cells.length < 42) cells.push(null);

  const shift = (by: number) =>
    setView((v) => {
      const d = new Date(v.year, v.month + by, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  const canNext = new Date(view.year, view.month + 1, 1).getTime() <= maxDay;
  const canPrev = minDay === undefined || new Date(view.year, view.month, 0).getTime() >= minDay;

  return (
    <div className="select-none p-3">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shift(-1)}
          disabled={!canPrev}
          aria-label={t("Previous month")}
          className="inline-flex h-6 w-6 items-center justify-center text-grey-2 transition-colors hover:text-gold-1 disabled:opacity-30"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="text-[12px] font-semibold capitalize text-gold-1">{monthFmt.format(first)}</span>
        <button
          type="button"
          onClick={() => shift(1)}
          disabled={!canNext}
          aria-label={t("Next month")}
          className="inline-flex h-6 w-6 items-center justify-center text-grey-2 transition-colors hover:text-gold-1 disabled:opacity-30"
        >
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {weekdays.map((w) => (
          <span key={w} className="pb-1 text-[9.5px] uppercase tracking-wider text-grey-faint">
            {w}
          </span>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <span key={`e${i}`} />;
          const disabled = day > maxDay || (minDay !== undefined && day < minDay);
          const selected = value !== null && startOfDay(value) === day;
          return (
            <button
              key={day}
              type="button"
              disabled={disabled}
              onClick={() => onChange(day)}
              className={`h-7 text-[11.5px] tabular-nums transition-colors ${
                selected
                  ? "bg-gold-6/80 font-semibold text-gold-1 ring-1 ring-gold-3"
                  : disabled
                    ? "cursor-default text-grey-faint/40"
                    : `${day === today ? "text-gold-2 ring-1 ring-hex-line" : "text-grey-1"} hover:bg-hex-raised hover:text-gold-1`
              }`}
            >
              {new Date(day).getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
