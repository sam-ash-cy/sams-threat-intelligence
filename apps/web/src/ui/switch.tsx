import type { ReactNode } from "react";

/** An on/off setting that takes effect at once. For a choice sent with a form use `Checkbox`. */
export function Switch({
  checked,
  onCheckedChange,
  disabled,
  children,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  /** The visible label, which is also the accessible name. */
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="flex min-h-target items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={`flex h-4 w-7 items-center rounded-pill border border-border p-px ${checked ? "justify-end bg-inverse" : "bg-surface"}`}
      >
        <span
          className={`size-3 rounded-pill ${checked ? "bg-on-inverse" : "bg-text-secondary"}`}
        />
      </span>
      {children}
    </button>
  );
}
