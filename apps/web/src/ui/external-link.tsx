import type { ReactNode } from "react";
import { linkClass } from "./link-class.ts";

/** On every `<a>` to another site: a new tab that cannot reach back into this one. */
export const OUTSIDE_LINK = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Says so to a screen reader; sighted readers see the arrow. */
export const OpensInNewTab = () => <span className="sr-only"> (opens in a new tab)</span>;

/** True for an http(s) URL; anything else (javascript:, data:, junk) is never made a link. */
export function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * A link to another site, opened safely. URLs come from
 * Source data, so one that is not http(s) is shown as plain text.
 */
export function ExternalLink({ href, children }: { href: string; children?: ReactNode }) {
  if (!isWebUrl(href)) return <span className="break-all">{children ?? href}</span>;
  return (
    <a href={href} {...OUTSIDE_LINK} className={`${linkClass()} [overflow-wrap:anywhere]`}>
      {children ?? href}
      <span aria-hidden="true"> ↗</span>
      <OpensInNewTab />
    </a>
  );
}
