import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { cardClass } from "./card.tsx";
import type { RouteLink } from "./route-link.ts";

/** A grid of `EntryTile`s, one column on a phone. */
export function EntryTiles({
  label,
  columns = "sm:grid-cols-2 lg:grid-cols-4",
  children,
}: {
  label?: string;
  columns?: string;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className={`grid grid-cols-1 gap-3 ${columns}`}>
      {children}
    </ul>
  );
}

/** One named thing as a card that opens it: a Vendor, a Product, a Category. */
export function EntryTile({
  link,
  name,
  detail,
  children,
}: {
  link: RouteLink;
  name: string;
  detail?: ReactNode;
  /** Under the name: its Advisories by severity. */
  children?: ReactNode;
}) {
  return (
    <li>
      <Link {...link} className={`${cardClass("interactive")} h-full space-y-2 p-4!`}>
        <span className="block font-semibold text-accent">{name}</span>
        {detail && <span className="block text-dense text-text-secondary">{detail}</span>}
        {children}
      </Link>
    </li>
  );
}
