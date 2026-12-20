import type { SelectHTMLAttributes } from "react";
import { controlBox } from "./control-style.ts";

/** A native `<select>`: the browser's list works everywhere, including on phones. */
export function Select({
  invalid,
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      {...rest}
      aria-invalid={invalid || undefined}
      className={`${controlBox} w-full ${className ?? ""}`.trim()}
    />
  );
}
