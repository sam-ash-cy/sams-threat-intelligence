import { X } from "lucide-react";

/** An active filter above a list, a navy pill; pressing it removes that filter. */
export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove filter ${label}`}
      onClick={onRemove}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-pill bg-navy px-3 font-semibold text-dense text-on-navy hover:bg-navy-control"
    >
      {label}
      <X size={12} aria-hidden="true" />
    </button>
  );
}
