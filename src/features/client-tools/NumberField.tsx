/** A number field with a unit; empty or invalid input keeps the last value. */
export function NumberField({ label, ariaLabel, value, unit, min, max, step = 1, disabled, onChange }: { label: string; /** Without a visible label. */ ariaLabel?: string; disabled?: boolean; value: number; unit: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-grey-muted">
      {label}
      <span className="flex items-center gap-1.5">
        <input
          type="number"
          aria-label={ariaLabel}
          disabled={disabled}
          className="lol-input h-8 w-full min-w-0 px-2 text-[12px]"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
        <span className="shrink-0 text-grey-faint">{unit}</span>
      </span>
    </label>
  );
}
