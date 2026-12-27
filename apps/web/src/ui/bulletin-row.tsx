import type { BulletinSummary } from "@sti/core";
import { isWebUrl } from "./external-link.tsx";
import { CellLabel, type LinkRowColumns, linkRowClass } from "./link-row-table.tsx";
import { RelativeTime } from "./relative-time.tsx";
import { BulletinLabel } from "./severity-score.tsx";

/** The news table's columns, for `LinkRowTable`: narrower ones until the list is 768 px wide. */
export const BULLETIN_COLUMNS: LinkRowColumns = {
  widths:
    "@2xl:grid-cols-[8.5rem_8rem_minmax(0,1fr)_6rem_5.5rem] @3xl:grid-cols-[9rem_10rem_minmax(0,1fr)_9rem_7rem]",
  labels: ["Type", "Source", "News", "Product", "Published"],
  dateLast: true,
};

/** What tells one Bulletin from another in a list: a feed can post one address twice. */
export const bulletinKey = (b: BulletinSummary) => `${b.source.id} ${b.url} ${b.title}`;

const ROW = `${linkRowClass(BULLETIN_COLUMNS)} min-h-11 py-2.5 text-dense`;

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
  const { name, publisherKind: kind } = bulletin.source;
  const reported = kind !== null && kind !== "official" && kind !== "vendor";
  const cells = (
    <>
      <span className="w-36 shrink-0 @2xl:w-auto">
        <BulletinLabel kind={kind} />
      </span>
      <span className="w-40 shrink-0 truncate text-text-secondary @2xl:w-auto">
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
        className={`min-w-0 truncate text-text-secondary ${bulletin.product === null ? "hidden @2xl:block" : ""}`}
      >
        {bulletin.product !== null && (
          <>
            <CellLabel>Product</CellLabel>
            {bulletin.product.name}
          </>
        )}
      </span>
      <span className="ml-auto shrink-0 text-text-secondary @2xl:text-right">
        <RelativeTime iso={bulletin.publishedAt?.toISOString() ?? null} />
      </span>
    </>
  );
  if (!isWebUrl(bulletin.url)) return <div className={ROW}>{cells}</div>;
  return (
    <a href={bulletin.url} target="_blank" rel="noopener noreferrer" data-row="" className={ROW}>
      {cells}
    </a>
  );
}
