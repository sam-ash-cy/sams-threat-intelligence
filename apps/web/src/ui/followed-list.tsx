import { Link } from "@tanstack/react-router";
import type { FollowKind } from "../following/following-store.ts";
import { IconButton } from "./icon-button.tsx";

/** Above this many, chips give way to a compact list. */
const MOST_CHIPS = 20;

/**
 * The Followed Products or Vendors, each a link with an unfollow button: chips
 * while there are few, else a compact list in columns. A slug with no name yet
 * is shown as it is; one the Catalog no longer has is marked, not linked.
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
  const compact = slugs.length > MOST_CHIPS;
  return (
    <ul
      aria-label={kind === "vendors" ? "Followed Vendors" : "Followed Products"}
      className={
        compact
          ? "grid gap-x-4 rounded-control border border-hairline bg-surface px-3 py-1 sm:grid-cols-2 lg:grid-cols-4"
          : "flex flex-wrap gap-2"
      }
    >
      {slugs.map((slug) => (
        <FollowedEntry
          key={slug}
          kind={kind}
          slug={slug}
          name={nameOf.get(slug)}
          untracked={untracked(slug)}
          compact={compact}
          onUnfollow={onUnfollow}
        />
      ))}
    </ul>
  );
}

function FollowedEntry({
  kind,
  slug,
  name,
  untracked,
  compact,
  onUnfollow,
}: {
  kind: FollowKind;
  slug: string;
  name: string | undefined;
  untracked: boolean;
  compact: boolean;
  onUnfollow: (slug: string) => void;
}) {
  const label = untracked ? (
    <span className="min-w-0 wrap-anywhere text-text-secondary text-dense">
      <span className="font-mono">{slug}</span> (no longer tracked)
    </span>
  ) : (
    <Link
      to={kind === "vendors" ? "/vendors/$slug" : "/products/$slug"}
      params={{ slug }}
      className={`inline-flex min-h-target min-w-0 items-center wrap-anywhere text-dense ${name ? "" : "font-mono"}`}
    >
      {name ?? slug}
    </Link>
  );
  const remove = (
    <IconButton
      // A Vendor and a Product can share a name (Wazuh), so the Vendor's button says which.
      label={`Unfollow ${kind === "vendors" ? "Vendor " : ""}${name ?? slug}`}
      onClick={() => onUnfollow(slug)}
      className="size-target shrink-0 text-text-secondary"
    >
      ×
    </IconButton>
  );
  return compact ? (
    <li className="flex items-center justify-between gap-2">
      {label}
      {remove}
    </li>
  ) : (
    <li>
      <span className="inline-flex min-h-target items-center gap-1 rounded-control border border-hairline bg-surface pr-0 pl-2 text-dense">
        {label}
        {remove}
      </span>
    </li>
  );
}
