import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * A button that shows only an icon. `label` is required: it is the accessible
 * name, so an icon-only control can never be nameless.
 */
export function IconButton({
  label,
  children,
  className,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> & {
  label: string;
  /** The icon or glyph; hidden from assistive technology. */
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      className={`grid size-control place-items-center rounded-control hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-50 ${className ?? ""}`.trim()}
    >
      <span aria-hidden="true" className="contents">
        {children}
      </span>
    </button>
  );
}
