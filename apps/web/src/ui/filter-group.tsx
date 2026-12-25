import type { ReactNode } from "react";

/** One named set of filter controls: a fieldset with its legend. */
export function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}
