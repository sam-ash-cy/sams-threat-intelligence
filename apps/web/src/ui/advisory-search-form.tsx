import { useNavigate } from "@tanstack/react-router";
import { Button } from "./button.tsx";
import { SearchInput } from "./search-input.tsx";

/** Searches the Advisories on Latest, from a page that is not yet searching (ADR-0057). */
export function AdvisorySearchForm() {
  const navigate = useNavigate();
  return (
    <search>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
          if (q) void navigate({ to: "/", search: { q: q.slice(0, 200) } });
        }}
      >
        <SearchInput name="q" aria-label="Search Advisories" className="min-w-0 flex-1" />
        <Button type="submit">Search</Button>
      </form>
    </search>
  );
}
