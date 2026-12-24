import { Menu, X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { CategoryMenuList } from "./category-menu-list.tsx";
import { IconButton } from "./icon-button.tsx";
import { LG_WIDE, usePhoneOverlay } from "./use-phone-overlay.ts";

/**
 * The phone and tablet menu (ADR-0057; below 1024 px since ADR-0068). Radix Dialog keeps focus inside, closes on Escape,
 * returns focus to the button, sets `aria-expanded` and stops the page scrolling.
 */
export function NavigationDrawer({ links }: { links: (close: () => void) => ReactNode }) {
  const { open, setOpen, onCloseAutoFocus } = usePhoneOverlay(LG_WIDE);
  const close = () => setOpen(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <IconButton label="Menu" className="lg:hidden">
          <Menu size={16} />
        </IconButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-(--z-dialog) bg-black/30" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-y-0 right-0 z-(--z-dialog) w-72 max-w-full overflow-y-auto border-border border-l bg-surface p-3"
        >
          <div className="mb-2 flex items-center justify-between">
            <Dialog.Title className="font-semibold">Menu</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label="Close menu">
                <X size={16} />
              </IconButton>
            </Dialog.Close>
          </div>
          <nav aria-label="Menu" className="space-y-3">
            <div className="flex flex-col">{links(close)}</div>
            <div>
              <h2 className="mb-1 px-2 font-medium">Categories</h2>
              <CategoryMenuList onNavigate={close} />
            </div>
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
