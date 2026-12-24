import type { ReactNode } from "react";

const look =
  "inline-flex min-h-target items-center rounded-control border border-hairline px-2 text-dense";

/**
 * A small label. Static by default; give it `onClick` and it is a toggle button
 * (`pressed` is announced). `trailing` is for a control placed inside the chip.
 */
export function Chip({
  children,
  mono,
  pressed,
  onClick,
  trailing,
  className,
}: {
  children: ReactNode;
  /** Identifiers and IDs are set in monospace. */
  mono?: boolean;
  pressed?: boolean;
  onClick?: () => void;
  trailing?: ReactNode;
  className?: string;
}) {
  const classes = `${look} ${mono ? "font-mono" : ""} ${className ?? ""}`.trim();
  if (onClick) {
    const toggle = (
      <button
        type="button"
        aria-pressed={pressed ?? false}
        onClick={onClick}
        className={`${classes} aria-pressed:border-text aria-pressed:bg-inverse aria-pressed:text-on-inverse`}
      >
        {children}
      </button>
    );
    // A control can't sit inside a <button>, so `trailing` goes beside it in one group.
    if (!trailing) return toggle;
    return (
      <span className="inline-flex items-center gap-1">
        {toggle}
        {trailing}
      </span>
    );
  }
  return (
    <span className={`${classes} ${trailing ? "gap-1 pr-0" : ""}`.trim()}>
      {children}
      {trailing}
    </span>
  );
}
