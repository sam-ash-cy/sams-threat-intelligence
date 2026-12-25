import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import { controlBox } from "./control-style.ts";

// The header's field: navy on navy, white text, as the design's header search.
const navyBox =
  "min-h-control rounded-control border border-navy-line bg-navy-control px-2 text-on-navy placeholder:text-on-navy-secondary";

/** A search field with a magnifier. `aria-label` is required: the icon is not a name. */
export function SearchInput({
  className,
  onNavy = false,
  ...rest
}: Omit<ComponentProps<"input">, "type" | "aria-label"> & {
  "aria-label": string;
  /** Sits on the navy header bar. */
  onNavy?: boolean;
}) {
  return (
    <span className={`relative block ${className ?? ""}`.trim()}>
      <Search
        size={16}
        aria-hidden="true"
        className={`-translate-y-1/2 pointer-events-none absolute top-1/2 left-2 ${onNavy ? "text-on-navy-secondary" : "text-text-secondary"}`}
      />
      <input type="search" {...rest} className={`${onNavy ? navyBox : controlBox} w-full pl-8`} />
    </span>
  );
}
