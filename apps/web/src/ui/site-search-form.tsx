import { useNavigate } from "@tanstack/react-router";
import { Button } from "./button.tsx";
import { SearchInput } from "./search-input.tsx";

/** The search box of Latest, the search page and the not-found state: opens `/search`. */
export function SiteSearchForm({
  defaultValue = "",
  large = false,
}: {
  defaultValue?: string;
  /** The search page's own box: taller, with bigger text. */
  large?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <search>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
          if (q) void navigate({ to: "/search", search: { q: q.slice(0, 200) } });
        }}
      >
        <SearchInput
          name="q"
          defaultValue={defaultValue}
          aria-label="Search everything"
          placeholder="Product, vendor, CVE ID or words"
          className={`min-w-0 flex-1 ${large ? "[&_input]:min-h-14 [&_input]:text-[17px]" : ""}`}
        />
        <Button type="submit" {...(large && { variant: "primary", size: "large" })}>
          Search
        </Button>
      </form>
    </search>
  );
}
