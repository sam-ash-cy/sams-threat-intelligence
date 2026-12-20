import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { controlBox } from "./control-style.ts";

/** A search field with a magnifier. `aria-label` is required: the icon is not a name. */
export function SearchInput({
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "aria-label"> & { "aria-label": string }) {
  return (
    <span className={`relative block ${className ?? ""}`.trim()}>
      <Search
        size={16}
        aria-hidden="true"
        className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2 text-text-secondary"
      />
      <input type="search" {...rest} className={`${controlBox} w-full pl-8`} />
    </span>
  );
}
