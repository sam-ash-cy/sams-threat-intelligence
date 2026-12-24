import type { ReactNode } from "react";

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
 * A link to another site, opened safely (ADR-0014, ADR-0022). URLs come from
 * Source data, so one that is not http(s) is shown as plain text.
 */
export function ExternalLink({ href, children }: { href: string; children?: ReactNode }) {
  if (!isWebUrl(href)) return <span className="break-all">{children ?? href}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent underline underline-offset-2 [overflow-wrap:anywhere]"
    >
      {children ?? href}
      <span aria-hidden="true"> ↗</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
