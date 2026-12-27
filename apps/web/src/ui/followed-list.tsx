import { Link } from "@tanstack/react-router";
import type { FollowKind } from "../following/following-store.ts";
import { Button } from "./button.tsx";
import { DataTable } from "./data-table.tsx";
import { linkClass } from "./link-class.ts";
import { PAGE_SIZE, PagedRows, usePageNumber } from "./pagination.tsx";

const PAGE_FIELD = { vendors: "vendorsPage", products: "productsPage" } as const;

/** The page of a Followed list in the URL. Unfollowing the last row of the last page shows the page before it. */
export const useFollowedPage = (kind: FollowKind, total: number) =>
  Math.min(usePageNumber(PAGE_FIELD[kind]), Math.max(1, Math.ceil(total / PAGE_SIZE)));

/**
 * The Followed Products or Vendors as a table, a page at a time, each a link with an
 * Unfollow button. A slug with no name yet is shown as it is; one the Catalog no longer
 * has is marked, not linked.
 */
export function FollowedList({
  kind,
  slugs,
  nameOf,
  untracked,
  onUnfollow,
}: {
  kind: FollowKind;
  slugs: readonly string[];
  nameOf: ReadonlyMap<string, string>;
  untracked: (slug: string) => boolean;
  onUnfollow: (slug: string) => void;
}) {
  const noun = kind === "vendors" ? "Vendor" : "Product";
  return (
    <PagedRows items={slugs} field={PAGE_FIELD[kind]} label={`Followed ${noun}s`}>
      {(rows) => (
        <DataTable
          caption={`Followed ${noun}s`}
          columns={[
            {
              label: noun,
              rowHeader: true,
              cell: (slug) =>
                untracked(slug) ? (
                  <span className="text-text-secondary">
                    <span className="font-mono">{slug}</span> (no longer tracked)
                  </span>
                ) : (
                  <Link
                    to={kind === "vendors" ? "/vendors/$slug" : "/products/$slug"}
                    params={{ slug }}
                    className={`${linkClass("name")} ${nameOf.has(slug) ? "" : "font-mono"}`}
                  >
                    {nameOf.get(slug) ?? slug}
                  </Link>
                ),
            },
            {
              label: "Unfollow",
              hideLabel: true,
              className: "text-right",
              cell: (slug) => (
                <Button
                  // A Vendor and a Product can share a name (Wazuh), so the Vendor's button says which.
                  aria-label={`Unfollow ${kind === "vendors" ? "Vendor " : ""}${nameOf.get(slug) ?? slug}`}
                  onClick={() => onUnfollow(slug)}
                >
                  Unfollow
                </Button>
              ),
            },
          ]}
          rows={rows}
          rowKey={(slug) => slug}
        />
      )}
    </PagedRows>
  );
}
