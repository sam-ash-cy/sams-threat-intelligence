import type { InputHTMLAttributes } from "react";
import { controlBox } from "./control-style.ts";

/** A one-line text field. Give it a visible label or `aria-label`; `invalid` sets `aria-invalid`. */
export function TextInput({
  invalid,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { invalid?: boolean }) {
  return (
    <input
      type="text"
      {...rest}
      aria-invalid={invalid || undefined}
      className={`${controlBox} w-full ${className ?? ""}`.trim()}
    />
  );
}
