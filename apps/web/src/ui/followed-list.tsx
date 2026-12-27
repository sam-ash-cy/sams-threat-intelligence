import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import type { FollowKind } from "../following/following-store.ts";
import { Button } from "./button.tsx";
import { Card } from "./card.tsx";
import { PAGE_SIZE, Pagination, pageOf, usePageNumber } from "./pagination.tsx";

const cell = "py-2 pr-3 align-middle";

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
  const field = PAGE_FIELD[kind];
  const page = useFollowedPage(kind, slugs.length);
  const top = useRef<HTMLDivElement>(null);
  const noun = kind === "vendors" ? "Vendor" : "Product";
  return (
    <div ref={top} className="scroll-mt-24 space-y-3">
      <Card className="p-0! px-4!">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Followed {noun}s</caption>
          <thead className="text-dense text-text-secondary">
            <tr>
              <th scope="col" className={`${cell} font-normal`}>
                {noun}
              </th>
              <th scope="col" className={`${cell} pr-0 text-right font-normal`}>
                <span className="sr-only">Unfollow</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageOf(slugs, page).map((slug) => {
              const name = nameOf.get(slug);
              return (
                <tr key={slug} className="border-hairline border-t">
                  <th scope="row" className={`${cell} font-normal`}>
                    {untracked(slug) ? (
                      <span className="wrap-anywhere text-text-secondary">
                        <span className="font-mono">{slug}</span> (no longer tracked)
                      </span>
                    ) : (
                      <Link
                        to={kind === "vendors" ? "/vendors/$slug" : "/products/$slug"}
                        params={{ slug }}
                        className={`font-semibold text-accent wrap-anywhere hover:underline ${name ? "" : "font-mono"}`}
                      >
                        {name ?? slug}
                      </Link>
                    )}
                  </th>
                  <td className={`${cell} pr-0 text-right`}>
                    <Button
                      // A Vendor and a Product can share a name (Wazuh), so the Vendor's button says which.
                      aria-label={`Unfollow ${kind === "vendors" ? "Vendor " : ""}${name ?? slug}`}
                      onClick={() => onUnfollow(slug)}
                    >
                      Unfollow
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Pagination
        page={page}
        total={slugs.length}
        field={field}
        label={`Followed ${noun}s`}
        top={top}
      />
    </div>
  );
}
