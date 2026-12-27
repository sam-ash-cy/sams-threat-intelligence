import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { withPage } from "./pagination.tsx";
import { SearchInput } from "./search-input.tsx";
import { useAfterTyping } from "./use-after-typing.ts";

/**
 * The box that searches the list on its page. The words live in the URL as `q`, so a link
 * and Back keep them, and new words go back to the list's first page.
 */
export function ListSearchBox({
  label,
  placeholder = label,
  className = "w-full max-w-2xl",
  asksServer = false,
}: {
  label: string;
  placeholder?: string;
  className?: string;
  /** The list comes from the server: wait until typing pauses, not a request on every key. */
  asksServer?: boolean;
}) {
  const { q = "" }: { q?: string } = useSearch({ strict: false });
  const navigate = useNavigate();
  const show = (words: string) =>
    navigate({
      to: ".",
      search: (prev: Record<string, unknown>) =>
        withPage("page", 1)({ ...prev, q: words || undefined }),
      replace: true,
      resetScroll: false,
    });
  const box = { "aria-label": label, placeholder, className, maxLength: 200 };
  return asksServer ? (
    <PausedSearchInput {...box} q={q} onPause={show} />
  ) : (
    <SearchInput {...box} value={q} onChange={(event) => show(event.target.value)} />
  );
}

function PausedSearchInput({
  q,
  onPause,
  ...box
}: {
  q: string;
  onPause: (words: string) => void;
  "aria-label": string;
}) {
  const [typed, setTyped] = useState(q);
  const settled = useAfterTyping(typed);
  // Only a URL change from elsewhere (Back, "Clear the filters") resets the box:
  // the trimmed q we wrote ourselves must not eat a space the reader just typed.
  useEffect(() => setTyped((t) => (t.trim() === q.trim() ? t : q)), [q]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a pause in typing moves the URL; a new q alone must not write the old words back.
  useEffect(() => {
    if (settled.trim() !== q.trim()) onPause(settled.trim());
  }, [settled]);
  return <SearchInput {...box} value={typed} onChange={(event) => setTyped(event.target.value)} />;
}
