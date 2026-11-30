"use client";

/** A settings row with an on/off switch. */
export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = `toggle-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="flex items-start gap-4 p-4 sm:p-5">
      <div className="min-w-0 flex-1">
        <h3 id={id} className="text-sm font-semibold text-ink">
          {label}
        </h3>
        <div className="mt-0.5 text-xs text-muted">{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative grid h-11 w-14 shrink-0 place-items-center disabled:opacity-50"
      >
        <span
          aria-hidden
          className={`block h-7 w-12 rounded-full border transition-colors ${
            checked ? "border-accentFill bg-accentFill" : "border-border bg-surface2"
          }`}
        />
        <span
          aria-hidden
          className={`absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
            checked ? "translate-x-[10px]" : "-translate-x-[10px]"
          }`}
        />
      </button>
    </div>
  );
}
