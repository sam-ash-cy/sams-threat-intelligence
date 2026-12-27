import { Link } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import type { ReactNode } from "react";
import { CategoryMenuList } from "./category-menu-list.tsx";
import { IconButton } from "./icon-button.tsx";
import { PhoneDialog } from "./phone-dialog.tsx";
import { SiteSearchForm } from "./site-search-form.tsx";
import { usePhoneOverlay } from "./use-phone-overlay.ts";

const DRAWER_EXTRA = "flex min-h-control items-center rounded-control px-3 hover:bg-surface-sunken";

/** The phone and tablet menu (below 1024 px). */
export function NavigationDrawer({ links }: { links: (close: () => void) => ReactNode }) {
  const { open, setOpen, onCloseAutoFocus } = usePhoneOverlay();
  const close = () => setOpen(false);
  return (
    <PhoneDialog
      title="Menu"
      look="drawer"
      open={open}
      onOpenChange={setOpen}
      onCloseAutoFocus={onCloseAutoFocus}
      trigger={
        <IconButton label="Menu" onNavy className="lg:hidden">
          <Menu size={16} />
        </IconButton>
      }
    >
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
    </PhoneDialog>
  );
}
