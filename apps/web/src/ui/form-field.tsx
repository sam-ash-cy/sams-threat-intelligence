import type { ReactNode } from "react";

/** One field of a form: its label above it, and a hint between them when it needs one. */
export function FormField({
  label,
  hint,
  className = "block",
  children,
}: {
  label: string;
  hint?: string;
  /** Its place in the form's layout. */
  className?: string;
  /** The `TextInput`, `TextArea` or `Select`. */
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child
    <label className={`${className} space-y-1`}>
      <span className="block font-medium">{label}</span>
      {hint && <span className="block text-dense text-text-secondary">{hint}</span>}
      {children}
    </label>
  );
}

/** What is wrong with a form, read out as soon as it shows. Nothing while `children` is null. */
export function FormProblem({
  id,
  children,
}: {
  /** For the field's `aria-describedby`. */
  id?: string;
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="text-text-secondary">
      {children}
    </p>
  );
}
