import { Link } from "@tanstack/react-router";

/** Categories as a wrapping row of links. */
export function CategoryLinks({
  categories,
  label,
}: {
  categories: readonly { slug: string; name: string }[];
  label: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {categories.map((c) => (
        <li key={c.slug}>
          <Link
            to="/categories/$slug"
            params={{ slug: c.slug }}
            className="inline-flex min-h-target items-center rounded-control border border-hairline bg-surface px-2 text-dense hover:border-border"
          >
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
