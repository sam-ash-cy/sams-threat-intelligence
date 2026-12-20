import { Link } from "@tanstack/react-router";

export function ProductChip({ slug, name }: { slug: string; name: string }) {
  return (
    <Link
      to="/products/$slug"
      params={{ slug }}
      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-[6px] border border-hairline px-2 text-text-secondary text-xs hover:border-border"
    >
      {name}
    </Link>
  );
}
