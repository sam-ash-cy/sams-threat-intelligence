import type { Severity } from "@sti/core";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { type AdvisoryFilters, clearFilters } from "../filters/advisory-filters.ts";
import { Button } from "./button.tsx";
import { FilterPanel } from "./filter-panel.tsx";
import { IconButton } from "./icon-button.tsx";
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
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(filters);
        setOpen(next);
      }}
    >
      <Dialog.Trigger asChild>
        <Button className="lg:hidden">{count > 0 ? `Filters (${count})` : "Filters"}</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-(--z-dialog) bg-navy/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-x-0 bottom-0 z-(--z-dialog) flex max-h-[85dvh] flex-col rounded-t-card border-hairline border-t bg-surface shadow-overlay"
        >
          <div className="flex items-center justify-between border-hairline border-b px-4 py-2">
            <Dialog.Title className="font-semibold">Filters</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label="Close filters">
                <X size={16} />
              </IconButton>
            </Dialog.Close>
          </div>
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
