import { CheckIcon, FlameIcon } from "./icons.tsx";

/** Listed in CISA KEV: white on red, the only red tag. */
export function ExploitedTag({ addedOn }: { addedOn?: string | null | undefined }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-flex items-center gap-1 rounded-tag bg-exploited px-2 py-0.5 font-semibold text-dense text-on-navy">
        <FlameIcon size={10} />
        Exploited
      </span>
      {addedOn && <span>added to CISA KEV {addedOn.slice(0, 10)}</span>}
    </span>
  );
}

/** A Source states a fixed version: green text with a tick. */
export function FixedTag() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-dense text-fixed">
      <CheckIcon />
      Fixed
    </span>
  );
}
