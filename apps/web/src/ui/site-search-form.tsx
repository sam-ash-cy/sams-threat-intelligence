import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "./button.tsx";
import { isTyping } from "./move-through-rows.ts";
import { SearchInput } from "./search-input.tsx";

/**
 * A search box that opens `/search?q=`: on Latest, the search page, the not-found state, the
 * header bar and the phone menu. What is typed shows in the box; Enter or Search runs it.
 */
export function SiteSearchForm({
  defaultValue = "",
  large = false,
  inHeader = false,
}: {
  /** The query already run, such as the search page's own `q`. */
  defaultValue?: string;
  /** The search page's own box: taller, with bigger text. */
  large?: boolean;
  /** The header bar's field: navy, no button, and `/` puts the cursor in it. */
  inHeader?: boolean;
}) {
  const navigate = useNavigate();
  const [text, setText] = useState(defaultValue);
  const input = useRef<HTMLInputElement>(null);
  // A new query from a link or the back button shows in the box.
  useEffect(() => setText(defaultValue), [defaultValue]);

  useEffect(() => {
    if (!inHeader) return;
    const onKey = (event: KeyboardEvent) => {
      const box = input.current;
      if (event.key !== "/" || isTyping(event.target) || !box?.checkVisibility?.()) return;
      event.preventDefault();
      box.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inHeader]);

  return (
    <search>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const q = text.trim();
          if (q) void navigate({ to: "/search", search: { q: q.slice(0, 200) } });
        }}
      >
        <SearchInput
          ref={input}
          name="q"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={200}
          aria-label={inHeader ? "Search" : "Search everything"}
          placeholder={
            inHeader ? "Search CVE, product, vendor" : "Product, vendor, CVE ID or words"
          }
          onNavy={inHeader}
          className={`min-w-0 flex-1 ${large ? "[&_input]:min-h-14 [&_input]:text-[17px]" : ""}`}
        />
        {!inHeader && (
          <Button type="submit" {...(large && { variant: "primary", size: "large" })}>
            Search
          </Button>
        )}
      </form>
    </search>
  );
}
