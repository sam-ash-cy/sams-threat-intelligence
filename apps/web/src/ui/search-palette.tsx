import { useNavigate } from "@tanstack/react-router";
import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { useSearch } from "../api/api-queries.ts";
import { isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { SEVERITY_LABELS } from "../filters/advisory-filters.ts";
import { SearchIcon } from "./icons.tsx";
import { isTyping } from "./move-through-rows.ts";
import { SeverityScore } from "./severity-score.tsx";

const groupClass =
  "px-1 py-1 text-body [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-text-secondary [&_[cmdk-group-heading]]:text-dense";
const itemClass =
  "flex min-h-control cursor-pointer items-center gap-2 rounded-control px-2 data-[selected=true]:bg-surface-sunken";

/**
 * The header search: ⌘K or `/` opens a palette over `/api/search`. A pasted CVE ID or any Alias
 * finds its Advisory, a CWE ID its weakness Category; the last item always opens the search page.
 */
export function SearchPalette() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const results = useSearch(q);

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 150);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const isCmdK = event.key === "k" && (event.metaKey || event.ctrlKey);
      const isSlash = event.key === "/" && !isTyping(event.target);
      if (isCmdK || isSlash) {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const go = (to: () => Promise<void>) => {
    setOpen(false);
    setText("");
    void to();
  };
  const trimmed = text.trim();
  // Only results for what is typed now: never the last query's while the next loads.
  const found = q === trimmed && !results.isPlaceholderData ? results.data : undefined;

  // When results arrive, highlight the best hit, so Enter on a pasted CVE ID opens it.
  const [selected, setSelected] = useState("");
  const firstHit =
    found?.idMatch?.kind === "category"
      ? `category ${found.idMatch.slug}`
      : found?.advisories[0]
        ? `advisory ${found.advisories[0].id}`
        : found?.products[0]
          ? `product ${found.products[0].slug}`
          : found?.categories[0]
            ? `category ${found.categories[0].slug}`
            : "full search";
  useEffect(() => setSelected(firstHit), [firstHit]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-control items-center gap-2.5 rounded-control border border-navy-line bg-navy-control px-3 text-on-navy-secondary hover:text-on-navy md:min-w-60"
      >
        <SearchIcon />
        {/* The visible word is the name, so a voice command "click Search" finds it (WCAG 2.5.3). */}
        <span className="sr-only md:not-sr-only md:flex-1 md:text-left">Search</span>
        <span aria-hidden="true" className="hidden md:inline">
          <kbd className="rounded-tag border border-navy-line px-1.5 font-mono text-[12px]">⌘K</kbd>
        </span>
      </button>
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Search Products, Vendors, Categories and Advisories"
        shouldFilter={false}
        value={selected}
        onValueChange={setSelected}
        overlayClassName="fixed inset-0 bg-navy/50"
        contentClassName="fixed top-24 left-1/2 w-[min(640px,92vw)] -translate-x-1/2 rounded-card border border-hairline bg-surface shadow-overlay"
      >
        <Command.Input
          value={text}
          onValueChange={setText}
          placeholder="Product, vendor or CVE ID…"
          className="w-full border-hairline border-b bg-transparent px-3 py-3 outline-none"
        />
        <Command.List className="max-h-96 overflow-y-auto p-1">
          {trimmed !== "" && found && (
            <>
              {found.advisories.length > 0 && (
                <Command.Group heading="Advisories" className={groupClass}>
                  {found.advisories.map((a) => (
                    <Command.Item
                      key={a.id}
                      value={`advisory ${a.id}`}
                      className={itemClass}
                      onSelect={() =>
                        go(() => navigate({ to: "/advisories/$id", params: { id: a.id } }))
                      }
                    >
                      <SeverityScore severity={a.severity} size="small">
                        {SEVERITY_LABELS[a.severity]}
                      </SeverityScore>
                      <span className="font-mono">{a.id}</span>
                      <span className="truncate text-text-secondary">{a.title}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {found.products.length > 0 && (
                <Command.Group heading="Products" className={groupClass}>
                  {found.products.map((p) => (
                    <Command.Item
                      key={p.slug}
                      value={`product ${p.slug}`}
                      className={itemClass}
                      onSelect={() =>
                        go(() => navigate({ to: "/products/$slug", params: { slug: p.slug } }))
                      }
                    >
                      {p.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {found.vendors.length > 0 && (
                <Command.Group heading="Vendors" className={groupClass}>
                  {found.vendors.map((v) => (
                    <Command.Item
                      key={v.slug}
                      value={`vendor ${v.slug}`}
                      className={itemClass}
                      onSelect={() =>
                        go(() => navigate({ to: "/vendors/$slug", params: { slug: v.slug } }))
                      }
                    >
                      {v.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {found.categories.length > 0 && (
                <Command.Group heading="Categories" className={groupClass}>
                  {found.categories.map((c) => (
                    <Command.Item
                      key={c.slug}
                      value={`category ${c.slug}`}
                      className={itemClass}
                      onSelect={() =>
                        go(() => navigate({ to: "/categories/$slug", params: { slug: c.slug } }))
                      }
                    >
                      {c.name}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </>
          )}
          {trimmed !== "" && (
            <Command.Item
              value="full search"
              className={itemClass}
              onSelect={() =>
                go(() => navigate({ to: "/search", search: { q: trimmed.slice(0, 200) } }))
              }
            >
              Search everything for “{trimmed}”
            </Command.Item>
          )}
          {results.isError && (
            <p role="alert" className="px-2 py-1 text-text-secondary">
              {isRateLimited(results.error)
                ? rateLimitedMessage(results.error)
                : "Search is not answering right now."}
            </p>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  );
}
