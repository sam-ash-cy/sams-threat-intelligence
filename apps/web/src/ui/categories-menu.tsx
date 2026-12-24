import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { CategoryMenuList } from "./category-menu-list.tsx";

/**
 * "Categories ▾" in the desktop header (ADR-0016, ADR-0057). A Popover rather
 * than a menu, so typing in the filter box stays text.
 */
export function CategoriesMenu({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  const active = useRouterState({ select: (s) => s.location.pathname.startsWith("/categories") });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={`${className} gap-1`} aria-current={active ? "true" : undefined}>
        Categories <ChevronDown size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="Categories"
          className="z-(--z-menu) max-h-(--radix-popover-content-available-height) w-72 overflow-y-auto rounded-control border border-border bg-surface p-2 shadow-lg"
        >
          <CategoryMenuList onNavigate={() => setOpen(false)} />
          {/* Below 1280 px the header has no room for Ecosystems, so it sits here (docs/ui-design.md). */}
          <Link
            to="/ecosystems"
            onClick={() => setOpen(false)}
            className="mt-2 flex min-h-target items-center border-hairline border-t px-2 pt-2 text-accent xl:hidden"
          >
            Package ecosystems
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
