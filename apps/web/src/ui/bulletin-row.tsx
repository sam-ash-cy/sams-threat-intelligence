import type { BulletinSummary } from "@sti/core";
import { isWebUrl } from "./external-link.tsx";
import { RelativeTime } from "./relative-time.tsx";
import { BulletinLabel } from "./severity-score.tsx";

/** The table's columns, from a 768 px wide list up, as the Advisory table's; below that a row stacks. */
const COLUMNS =
  "@3xl:grid @3xl:grid-cols-[9rem_10rem_minmax(0,1fr)_9rem_7rem] @3xl:items-center @3xl:gap-4";

/** The column names over a list of `BulletinRow`s. Each row says its own, for screen readers. */
export function BulletinTableHead() {
  return (
    <div
      aria-hidden="true"
      className={`hidden border-divider border-b bg-surface-sunken px-4 py-2.5 font-semibold text-[12px] text-text-secondary ${COLUMNS}`}
    >
      <span>Type</span>
      <span>Source</span>
      <span>News</span>
      <span>Product</span>
      <span className="text-right">Published</span>
    </div>
  );
}

/**
 * A Bulletin as one row of the news table, laid out as an Advisory row: a neutral "News" label where the
 * severity would be, and the feed's name where the ID would be. The
 * row links to the post itself, on the vendor's site. A Category feed's
 * Bulletin has no Product: the feed's name is its publisher.
 * Official and vendor feeds say so in the label; a project, researcher or
 * outlet is "Reported by" its name. The row lays out by its list's
 * width, so the title keeps a line of its own in a narrow aside. The title is
 * `relative` so its screen-reader note is clipped with it, not left past the page edge.
 */
export function BulletinRow({ bulletin }: { bulletin: BulletinSummary }) {
  const className = `flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-divider border-b bg-surface px-4 py-2.5 text-dense text-text last:border-b-0 hover:bg-[#f7f9ff] ${COLUMNS}`;
  const { name, publisherKind: kind } = bulletin.source;
  const reported = kind !== null && kind !== "official" && kind !== "vendor";
  const cells = (
    <>
      <span className="w-36 shrink-0 @3xl:w-auto">
        <BulletinLabel kind={kind} />
      </span>
      <span className="w-40 shrink-0 truncate text-text-secondary @3xl:w-auto">
        {reported ? `Reported by ${name}` : name}
      </span>
      <span className="relative min-w-0 flex-1 basis-full truncate">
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
      <span
        className={`min-w-0 truncate text-text-secondary ${bulletin.product === null ? "hidden @3xl:block" : ""}`}
      >
        {bulletin.product !== null && (
          <>
            <span className="sr-only">Product: </span>
            {bulletin.product.name}
          </>
        )}
      </span>
      <span className="ml-auto shrink-0 text-text-secondary @3xl:text-right">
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
