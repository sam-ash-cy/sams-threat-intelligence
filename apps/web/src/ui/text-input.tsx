import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";
import { controlBox } from "./control-style.ts";

/** A one-line text field. Give it a visible label or `aria-label`; `invalid` sets `aria-invalid`. */
export function TextInput({
  invalid,
  className,
  type = "text",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  invalid?: boolean;
  /** `password` hides what is typed; `url` and `date` bring the phone keyboard and picker. */
  type?: "text" | "password" | "url" | "date";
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

/** A field of several lines, with the same look. */
export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={`${controlBox} w-full py-2 ${className ?? ""}`.trim()} />;
}
