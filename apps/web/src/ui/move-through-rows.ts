import { useEffect } from "react";

/** `j`/`k` move focus to the next or previous row link; Enter then opens it (ADR-0016). */
export function useJkRowKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "j" && event.key !== "k") return;
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      // Rows in a column hidden at this width cannot take focus, so they are skipped.
      const rows = [...document.querySelectorAll<HTMLElement>("[data-row]")].filter(
        (row) => row.checkVisibility?.() ?? true,
      );
      if (rows.length === 0) return;
      const at = rows.indexOf(document.activeElement as HTMLElement);
      const next = event.key === "j" ? Math.min(at + 1, rows.length - 1) : Math.max(at - 1, 0);
      rows[at === -1 ? 0 : next]?.focus();
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

/** True when a key press goes into a text box, so shortcuts stay out of the way. */
export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}
