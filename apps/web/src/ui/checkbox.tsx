import type { InputHTMLAttributes, ReactNode } from "react";

/** A checkbox with its visible label, so the accessible name always exists. */
export function Checkbox({
  children,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children"> & { children: ReactNode }) {
  return (
    <label className={`flex min-h-target items-center gap-2 ${className ?? ""}`.trim()}>
      <input type="checkbox" {...rest} />
      {children}
    </label>
  );
}
