import type { ReactNode } from "react";

/** A named group of choices: its name over a `SegmentedControl`, `Checkbox`es or buttons. */
export function ChoiceGroup({
  name,
  hideName = false,
  className = "",
  children,
}: {
  name: string;
  /** Read out but not shown, where the choices speak for themselves. */
  hideName?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className={`min-w-0 max-w-full ${className}`.trim()}>
      <legend className={hideName ? "sr-only" : "mb-2 font-semibold text-dense"}>{name}</legend>
      {children}
    </fieldset>
  );
}

/** A checkbox with its label beside it, the whole row pressable. */
export function Checkbox({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-target items-center gap-2.5 rounded-control px-1 hover:bg-page has-disabled:opacity-50 has-checked:font-semibold">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="size-4 shrink-0"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/** The box around a row of segments, buttons or links. */
export const SEGMENTS = "flex rounded-control bg-page p-1";

/** A segment of a joined choice; the chosen one is filled and bold, so it never relies on a shadow. */
export const SEGMENT =
  "min-h-8 flex-1 rounded-[7px] px-1 font-medium text-dense text-text-secondary hover:bg-surface hover:text-text aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-on-navy aria-[current=page]:bg-accent aria-[current=page]:font-bold aria-[current=page]:text-on-navy";

/**
 * One choice of a few, as joined buttons; the chosen one is filled in the accent blue and bold. The group's name comes
 * from its fieldset's legend; `name` is an option's full name for screen readers.
 */
export function SegmentedControl<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: { value: V; label: string; name?: string }[];
  onChange: (next: V) => void;
}) {
  return (
    <div className={SEGMENTS}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.name}
          onClick={() => onChange(o.value)}
          className={SEGMENT}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
