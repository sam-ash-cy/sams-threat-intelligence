import { Link } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import type { RouteLink } from "./route-link.ts";

export type Crumb = {
  label: ReactNode;
  /** Where it goes. Leave out for the current page, which is the last crumb. */
  link?: RouteLink;
  mono?: boolean;
};

/** "Categories / CMS / WordPress": the path to this page. The last crumb is the page itself. */
export function Breadcrumbs({
  items,
}: {
  /** A falsy entry is skipped, so a missing middle crumb is `first && {…}`. */
  items: readonly (Crumb | false | null | undefined)[];
}) {
  const crumbs = items.filter((crumb) => !!crumb);
  return (
    <nav aria-label="Breadcrumbs" className="text-text-secondary">
      {crumbs.map((crumb, index) => (
        // The trail is fixed per page render, so the position is a stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <Fragment key={index}>
          {index > 0 && " / "}
          {crumb.link ? (
            <Link {...crumb.link}>{crumb.label}</Link>
          ) : (
            <span aria-current="page" className={crumb.mono ? "font-mono" : undefined}>
              {crumb.label}
            </span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
