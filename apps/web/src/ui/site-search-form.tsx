import { useNavigate } from "@tanstack/react-router";
import { Button } from "./button.tsx";
import { SearchInput } from "./search-input.tsx";

/** The search box of Latest, the search page and the not-found state: opens `/search` (ADR-0048). */
export function SiteSearchForm({ defaultValue = "" }: { defaultValue?: string }) {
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
          placeholder="Product, CVE ID, words or kev:true cwe:89…"
          className="min-w-0 flex-1"
        />
        <Button type="submit">Search</Button>
      </form>
    </search>
  );
}
