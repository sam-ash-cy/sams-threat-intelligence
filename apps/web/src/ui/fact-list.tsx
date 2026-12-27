import { Fragment, type ReactNode } from "react";

/** Names and values in two columns, such as the fields of one record. */
export function FactList({
  facts,
  className = "",
}: {
  facts: readonly (readonly [name: string, value: ReactNode])[];
  className?: string;
}) {
  return (
    <dl className={`grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 ${className}`}>
      {facts.map(([name, value]) => (
        <Fragment key={name}>
          <dt className="text-text-secondary">{name}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
