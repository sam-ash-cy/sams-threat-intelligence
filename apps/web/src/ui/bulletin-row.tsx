import type { BulletinSummary } from "@sti/core";
import { isWebUrl } from "./external-link.tsx";
import { RelativeTime } from "./relative-time.tsx";
import { BulletinLabel } from "./severity-badge.tsx";

/**
 * A Bulletin in the Advisory row's layout: a neutral "News" label where the
 * severity would be, and the feed's name where the ID would be (ADR-0016). The
 * row links to the post itself, on the vendor's site. A Category feed's
 * Bulletin has no Product: the feed's name is its publisher (ADR-0042).
 * Official and vendor feeds say so in the label; a project, researcher or
 * outlet is "Reported by" its name (ADR-0042). The row lays out by its list's
 * width, so the title keeps a line of its own in a narrow aside.
 */
export function BulletinRow({ bulletin }: { bulletin: BulletinSummary }) {
  const className =
    "flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-hairline border-b bg-surface px-3 py-2 text-dense hover:bg-page @2xl:flex-nowrap";
  const { name, publisherKind: kind } = bulletin.source;
  const reported = kind !== null && kind !== "official" && kind !== "vendor";
  const cells = (
    <>
      <span className="w-36 shrink-0">
        <BulletinLabel kind={kind} />
      </span>
      <span className="w-40 shrink-0 truncate text-text-secondary">
        {reported ? `Reported by ${name}` : name}
      </span>
      <span className="min-w-0 flex-1 basis-full truncate @2xl:basis-auto">
        {bulletin.title}
        {isWebUrl(bulletin.url) && (
          <>
            <span aria-hidden="true" className="text-text-secondary">
              {" "}
              ↗
            </span>
            <span className="sr-only"> (opens the post on its own site, in a new tab)</span>
          </>
        )}
      </span>
      {bulletin.product !== null && (
        <span className="max-w-40 shrink-0 truncate text-text-secondary">
          {bulletin.product.name}
        </span>
      )}
      <span className="ml-auto shrink-0 text-text-secondary">
        <RelativeTime iso={bulletin.publishedAt?.toISOString() ?? null} />
      </span>
    </>
  );
  if (!isWebUrl(bulletin.url)) return <div className={className}>{cells}</div>;
  return (
    <a
      href={bulletin.url}
      target="_blank"
      rel="noopener noreferrer"
      data-row=""
      className={className}
    >
      {cells}
    </a>
  );
}
