import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { linkClass } from "./link-class.ts";

/** An Advisory's display ID, linked to its page. `shownAs` when the page has another ID. */
export function AdvisoryLink({ id, shownAs = id }: { id: string; shownAs?: string }) {
  return (
    <Link to="/advisories/$id" params={{ id }} className={`${linkClass("record")} font-mono`}>
      {shownAs}
    </Link>
  );
}

/** A tracked Product, linked to its page. */
export function ProductLink({
  slug,
  look = "record",
  children,
}: {
  slug: string;
  look?: Parameters<typeof linkClass>[0];
  children: ReactNode;
}) {
  return (
    <Link to="/products/$slug" params={{ slug }} className={linkClass(look)}>
      {children}
    </Link>
  );
}
