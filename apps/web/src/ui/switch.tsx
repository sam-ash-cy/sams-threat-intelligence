import type { ReactNode } from "react";

/** An on/off setting that takes effect at once: a 40 by 24 px track, the label beside it. */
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
      className="flex min-h-target w-full items-center justify-between gap-3 text-left disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
      <span
        aria-hidden="true"
        className={`flex h-6 w-10 shrink-0 items-center rounded-pill p-0.5 ${checked ? "justify-end bg-accent" : "bg-border"}`}
      >
        <span className="size-5 rounded-pill bg-surface shadow-raised" />
      </span>
    </button>
  );
}
