import { Link } from "@tanstack/react-router";
import { Card } from "./card.tsx";
import { linkClass } from "./link-class.ts";
import { Select } from "./select.tsx";
import { Switch } from "./switch.tsx";

/** What `/products` and `/vendors` keep in the URL besides the name filter. */
export interface DirectoryView {
  letter?: string | undefined;
  exploited?: boolean | undefined;
  order?: "advisories" | undefined;
}

const letterClass = (current: boolean) =>
  `inline-flex min-h-control min-w-control items-center justify-center rounded-control border font-mono text-dense ${current ? "border-text bg-inverse text-on-inverse" : "border-hairline bg-surface hover:border-border"}`;

/**
 * The left panel of the Products and Vendors pages: only those with exploited
 * Advisories, the order, and a first letter. Each choice is in the URL.
 */
export function DirectoryPanel({
  view,
  letters,
  onChange,
}: {
  view: DirectoryView;
  /** The first letters there are, in order. */
  letters: readonly string[];
  onChange: (next: DirectoryView) => void;
}) {
  return (
    <Card as="aside" aria-label="Filters" className="space-y-4 lg:w-72 lg:shrink-0">
      <Switch
        checked={view.exploited === true}
        onCheckedChange={(on) => onChange({ ...view, exploited: on || undefined })}
      >
        Has exploited advisories
      </Switch>
      <label className="block space-y-1">
        <span className="font-semibold">Sort by</span>
        <Select
          value={view.order ?? "name"}
          onChange={(e) =>
            onChange({ ...view, order: e.target.value === "advisories" ? "advisories" : undefined })
          }
        >
          <option value="name">Name</option>
          <option value="advisories">Most advisories</option>
        </Select>
      </label>
      {letters.length > 1 && (
        <nav aria-label="First letter" className="space-y-1">
          <p className="font-semibold">First letter</p>
          <ul className="flex flex-wrap gap-1">
            <li>
              <Link
                to="."
                search={(prev: Record<string, unknown>) => ({ ...prev, letter: undefined })}
                aria-current={view.letter === undefined ? "page" : undefined}
                className={`${letterClass(view.letter === undefined)} px-2`}
              >
                All
              </Link>
            </li>
            {letters.map((l) => (
              <li key={l}>
                <Link
                  to="."
                  search={(prev: Record<string, unknown>) => ({ ...prev, letter: l })}
                  aria-current={view.letter === l ? "page" : undefined}
                  className={letterClass(view.letter === l)}
                >
                  {l === "#" ? (
                    <>
                      <span aria-hidden="true">#</span>
                      <span className="sr-only">Other</span>
                    </>
                  ) : (
                    l
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </Card>
  );
}

/** When the name filter keeps none: search everything instead, or suggest one. */
export function NoNameMatch({ noun, q }: { noun: "product" | "vendor"; q: string }) {
  const words = q.trim();
  return (
    <Card>
      <p>
        {words === "" ? `No ${noun} matches these filters.` : `No ${noun} is called “${words}”.`}
      </p>
      <p className="mt-1 text-text-secondary">
        {words !== "" && (
          <>
            <Link to="/search" search={{ q: words }} className={linkClass()}>
              Search everything for “{words}”
            </Link>{" "}
            or{" "}
          </>
        )}
        <Link to="/suggest" className={linkClass()}>
          suggest a product
        </Link>{" "}
        to track.
      </p>
    </Card>
  );
}
