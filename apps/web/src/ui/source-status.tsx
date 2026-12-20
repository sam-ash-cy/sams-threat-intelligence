import type { CoverageStatus } from "@sti/core";

const LOOK: Record<CoverageStatus | "never", { shape: string; label: string }> = {
  working: { shape: "●", label: "Working" },
  failing: { shape: "▲", label: "Failing" },
  "needs-key": { shape: "○", label: "Needs a key" },
  never: { shape: "–", label: "Not synced yet" },
};

/** A Source's health as a shape and a word (ADR-0016). */
export function SourceStatus({ status }: { status: CoverageStatus | null }) {
  const look = LOOK[status ?? "never"];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        aria-hidden="true"
        className={status === "failing" ? "text-critical" : "text-text-secondary"}
      >
        {look.shape}
      </span>
      {look.label}
    </span>
  );
}
