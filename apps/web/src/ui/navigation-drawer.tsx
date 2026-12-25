import { Link } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { CategoryMenuList } from "./category-menu-list.tsx";
import { IconButton } from "./icon-button.tsx";
import { SiteSearchForm } from "./site-search-form.tsx";
import { usePhoneOverlay } from "./use-phone-overlay.ts";

const DRAWER_EXTRA = "flex min-h-control items-center rounded-control px-3 hover:bg-surface-sunken";

/**
 * The phone and tablet menu (below 1024 px). Radix Dialog keeps focus inside, closes on Escape,
 * returns focus to the button, sets `aria-expanded` and stops the page scrolling.
 */
export function NavigationDrawer({ links }: { links: (close: () => void) => ReactNode }) {
  const { open, setOpen, onCloseAutoFocus } = usePhoneOverlay();
  const close = () => setOpen(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <IconButton label="Menu" onNavy className="lg:hidden">
          <Menu size={16} />
        </IconButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-(--z-dialog) bg-navy/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-y-0 right-0 z-(--z-dialog) w-72 max-w-full overflow-y-auto border-hairline border-l bg-surface p-3 text-text shadow-overlay"
        >
          <div className="mb-2 flex items-center justify-between">
            <Dialog.Title className="font-semibold">Menu</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label="Close menu">
                <X size={16} />
              </IconButton>
            </Dialog.Close>
          </div>
          <div className="mb-3 md:hidden">
            <SiteSearchForm />
          </div>
          <nav aria-label="Menu" className="space-y-3">
            <div className="flex flex-col">
              {links(close)}
              <Link to="/ecosystems" className={DRAWER_EXTRA} onClick={close}>
                Package ecosystems
              </Link>
              <Link to="/about" className={DRAWER_EXTRA} onClick={close}>
                About
              </Link>
            </div>
            <div>
              <h2 className="mb-1 px-3 font-semibold">Categories</h2>
              <CategoryMenuList onNavigate={close} />
            </div>
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
