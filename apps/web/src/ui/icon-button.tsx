import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * A button that shows only an icon. `label` is required: it is the accessible
 * name, so an icon-only control can never be nameless.
 */
export function IconButton({
  label,
  children,
  className,
  onNavy = false,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> & {
  label: string;
  /** The icon or glyph; hidden from assistive technology. */
  children: ReactNode;
  /** On the navy header: white icon on a lighter navy hover, never a light tile under a white icon. */
  onNavy?: boolean;
}) {
  const tone = onNavy
    ? "text-on-navy hover:bg-navy-control active:bg-navy-line aria-expanded:bg-navy-control"
    : "hover:bg-surface-sunken";
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      className={`grid size-control place-items-center rounded-control ${tone} disabled:cursor-not-allowed disabled:opacity-50 ${className ?? ""}`.trim()}
    >
      <span aria-hidden="true" className="contents">
        {children}
      </span>
    </button>
  );
}
