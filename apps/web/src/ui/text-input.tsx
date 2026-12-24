import type { InputHTMLAttributes } from "react";
import { controlBox } from "./control-style.ts";

/** A one-line text field. Give it a visible label or `aria-label`; `invalid` sets `aria-invalid`. */
export function TextInput({
  invalid,
  className,
  type = "text",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  invalid?: boolean;
  /** `password` hides what is typed. */
  type?: "text" | "password";
}) {
  return (
    <input
      type={type}
      {...rest}
      aria-invalid={invalid || undefined}
      className={`${controlBox} w-full ${className ?? ""}`.trim()}
    />
  );
}
