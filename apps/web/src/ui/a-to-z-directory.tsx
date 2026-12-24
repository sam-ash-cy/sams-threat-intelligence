import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SearchInput } from "./search-input.tsx";

export interface DirectoryEntry {
  slug: string;
  name: string;
  /** A second, quieter line part, such as the Vendor of a Product. */
  detail?: string | null;
}

/** "A" to "Z" by the name's first letter, accents dropped; anything else is "#". */
export function letterOf(name: string): string {
  const first = name.normalize("NFD").charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

/** Entries whose name or detail holds every word of the filter, any case. */
export function filterEntries<T extends DirectoryEntry>(items: readonly T[], filter: string): T[] {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((item) => {
    const text = `${item.name} ${item.detail ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

function groupByLetter<T extends DirectoryEntry>(items: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const letter = letterOf(item.name);
    groups.set(letter, [...(groups.get(letter) ?? []), item]);
  }
  return [...groups.entries()].sort(([a], [b]) =>
    a === "#" ? 1 : b === "#" ? -1 : a < b ? -1 : 1,
  );
}

/**
 * An A to Z list with a name filter kept in the URL, so Back and a shared link
 * show the same list. Letters jump to their group; a filter that finds nothing
 * offers a search of everything instead (ADR-0068).
 */
export function AToZDirectory({
  items,
  noun,
  filter,
  onFilterChange,
  link,
}: {
  items: readonly DirectoryEntry[];
  /** Plural, lower case: "products". */
  noun: string;
  filter: string;
  onFilterChange: (next: string) => void;
  link: (entry: DirectoryEntry) => ReactNode;
}) {
  const shown = filterEntries(items, filter);
  const groups = groupByLetter(shown);
  const total = items.length.toLocaleString("en-GB");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchInput
          aria-label={`Filter ${noun} by name`}
          placeholder={`Filter ${noun} by name`}
          className="w-full sm:w-80"
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
        />
        <p role="status" className="text-dense text-text-secondary">
          {filter.trim() === ""
            ? `${total} ${noun}`
            : `${shown.length.toLocaleString("en-GB")} of ${total} ${noun}`}
        </p>
      </div>
      {groups.length > 1 && (
        <nav aria-label="Jump to letter" className="flex flex-wrap gap-1">
          {groups.map(([letter]) => (
            <a
              key={letter}
              href={`#letter-${letter === "#" ? "other" : letter}`}
              className="inline-flex min-h-control min-w-control items-center justify-center rounded-control border border-hairline bg-surface font-mono text-dense hover:border-border"
            >
              {letter}
            </a>
          ))}
        </nav>
      )}
      {shown.length === 0 ? (
        <div className="rounded-control border border-hairline bg-surface p-4">
          <p>
            No {noun.replace(/s$/, "")} is called “{filter.trim()}”.
          </p>
          <p className="mt-1 text-text-secondary">
            <Link to="/search" search={{ q: filter.trim() }} className="text-accent">
              Search everything for “{filter.trim()}”
            </Link>{" "}
            or{" "}
            <Link to="/suggest" className="text-accent">
              suggest a product
            </Link>{" "}
            to track.
          </p>
        </div>
      ) : (
        groups.map(([letter, entries]) => (
          <section
            key={letter}
            id={`letter-${letter === "#" ? "other" : letter}`}
            aria-labelledby={`letter-${letter === "#" ? "other" : letter}-heading`}
            className="space-y-1"
          >
            <h2
              id={`letter-${letter === "#" ? "other" : letter}-heading`}
              className="border-hairline border-b pb-1 font-semibold text-heading"
            >
              {letter === "#" ? "Other" : letter}
            </h2>
            <ul className="gap-x-6 sm:columns-2 lg:columns-3">
              {entries.map((entry) => (
                <li key={entry.slug} className="break-inside-avoid py-0.5">
                  {link(entry)}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
