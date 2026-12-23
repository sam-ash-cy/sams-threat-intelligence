import { X } from "lucide-react";

/** An active filter above a list; pressing it removes that filter (ADR-0057). */
export function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove filter ${label}`}
      onClick={onRemove}
      className="inline-flex min-h-target items-center gap-1 rounded-control border border-border bg-surface px-2 text-xs hover:bg-hairline"
    >
      {label}
      <X size={12} aria-hidden="true" />
    </button>
  );
}
