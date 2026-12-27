import type { Severity } from "@sti/core";
import { useState } from "react";
import { type AdvisoryFilters, clearFilters } from "../filters/advisory-filters.ts";
import { Button } from "./button.tsx";
import { FilterPanel } from "./filter-panel.tsx";
import { PhoneDialog } from "./phone-dialog.tsx";
import { usePhoneOverlay } from "./use-phone-overlay.ts";

/**
 * The phone filters: a bottom sheet whose choices reach the URL only on "Apply".
 * Closing it any other way throws the draft away.
 */
export function FilterSheet({
  filters,
  onApply,
  count,
  showCategory,
  showExploited = true,
  ranked = false,
  counts,
}: {
  filters: AdvisoryFilters;
  onApply: (next: AdvisoryFilters) => void;
  /** How many filters are on, shown on the button. */
  count: number;
  showCategory: boolean;
  showExploited?: boolean;
  ranked?: boolean;
  counts?: Record<Severity, number> | undefined;
}) {
  const { open, setOpen, onCloseAutoFocus } = usePhoneOverlay();
  const [draft, setDraft] = useState(filters);
  return (
    <PhoneDialog
      title="Filters"
      look="sheet"
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(filters);
        setOpen(next);
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      trigger={
        <Button className="lg:hidden">{count > 0 ? `Filters (${count})` : "Filters"}</Button>
      }
    >
      <div className="overflow-y-auto px-4 py-3">
        <FilterPanel
          filters={draft}
          onChange={setDraft}
          counts={counts}
          showCategory={showCategory}
          showExploited={showExploited}
          ranked={ranked}
        />
      </div>
      <div className="flex justify-between gap-2 border-hairline border-t px-4 py-2">
        <Button variant="quiet" onClick={() => setDraft(clearFilters(draft, ranked))}>
          Reset
        </Button>
        <Button
          onClick={() => {
            onApply(draft);
            setOpen(false);
          }}
        >
          Apply
        </Button>
      </div>
    </PhoneDialog>
  );
}
