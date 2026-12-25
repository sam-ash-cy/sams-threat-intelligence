import {
  type CSSProperties,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { SearchInput } from "./search-input.tsx";

/** The toggle under a shortened text or list: a real button that says what it opens. */
function ShowMoreButton({
  open,
  controls,
  more,
  onToggle,
}: {
  open: boolean;
  controls: string;
  /** Its words while closed: "Read more", "Show all 40". */
  more: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="inline-flex min-h-target cursor-pointer items-center font-semibold text-accent hover:underline"
    >
      {open ? "Show less" : more}
    </button>
  );
}

/**
 * Long text cut to `lines` lines, with Read more under it when it is longer. The cut is
 * CSS, so the whole text is in the page for search and screen readers.
 */
export function ShowMoreText({
  children,
  lines = 6,
  className = "",
}: {
  children: ReactNode;
  lines?: number;
  className?: string;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  // Measured before paint, so the button does not appear after the text has drawn.
  // shortcut: measured on render only, not on resize; add a ResizeObserver if a wider window must drop the button.
  useLayoutEffect(() => {
    const el = box.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1);
  });
  return (
    <div>
      <div
        id={id}
        ref={box}
        className={`${open ? "" : "max-h-[calc(var(--lines)*1lh)] overflow-hidden"} ${className}`}
        style={{ "--lines": lines } as CSSProperties}
      >
        {children}
      </div>
      {(long || open) && (
        <ShowMoreButton
          open={open}
          controls={id}
          more="Read more"
          onToggle={() => setOpen(!open)}
        />
      )}
    </div>
  );
}

/**
 * The first `shown` items of a long list, with Show all N under it. `children` draws the
 * list from the items to show, so a list keeps its own markup.
 */
export function ShowMoreList<T>({
  items,
  shown = 5,
  noun,
  children,
}: {
  items: readonly T[];
  shown?: number;
  /** What the items are, for the button: "Show all 40 products". */
  noun?: string;
  children: (visible: readonly T[]) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // One hidden item is shown rather than a button that opens just one.
  const long = items.length > shown + 1;
  return (
    <div>
      <div id={id}>{children(long && !open ? items.slice(0, shown) : items)}</div>
      {long && (
        <ShowMoreButton
          open={open}
          controls={id}
          more={`Show all ${items.length.toLocaleString("en")}${noun ? ` ${noun}` : ""}`}
          onToggle={() => setOpen(!open)}
        />
      )}
    </div>
  );
}

/** How many options a long filter group shows before "Show all". */
export const OPTIONS_SHOWN = 8;
/** From this many options, the opened group has a box to find one by name. */
export const OPTIONS_SEARCHED_FROM = 15;

/**
 * Every filter group's options: a short group shows them all; a long one shows the
 * chosen options, then the rest with the most results, up to `OPTIONS_SHOWN`, and
 * "Show all N" opens the rest in place, with a find box once there are
 * `OPTIONS_SEARCHED_FROM` or more. Hidden options are not drawn at all.
 * `children` draws the options to show, so a group keeps its own controls.
 */
export function LongOptionList<T>({
  options,
  nameOf,
  countOf,
  isSelected,
  noun,
  children,
}: {
  options: readonly T[];
  nameOf: (option: T) => string;
  /** Results behind an option: the collapsed group keeps the biggest. */
  countOf?: (option: T) => number | undefined;
  isSelected: (option: T) => boolean;
  /** What the options are, plural: "Show all 147 products", "Find products". */
  noun: string;
  children: (visible: readonly T[]) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  // One hidden option is shown rather than a button that opens just one.
  const long = options.length > OPTIONS_SHOWN + 1;
  const chosen = options.filter(isSelected);
  const rest = options.filter((o) => !isSelected(o));
  const byCount = countOf ? [...rest].sort((a, b) => (countOf(b) ?? 0) - (countOf(a) ?? 0)) : rest;
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = !long
    ? options
    : open
      ? [
          ...chosen,
          ...byCount.filter((o) => words.every((w) => nameOf(o).toLowerCase().includes(w))),
        ]
      : [...chosen, ...byCount.slice(0, Math.max(0, OPTIONS_SHOWN - chosen.length))];
  return (
    <div className="space-y-1">
      {long && open && options.length >= OPTIONS_SEARCHED_FROM && (
        <SearchInput
          aria-label={`Find ${noun}`}
          value={find}
          placeholder={`Find ${noun}`}
          maxLength={200}
          onChange={(event) => setFind(event.target.value)}
        />
      )}
      <div id={id}>{children(visible)}</div>
      {long && open && visible.length === chosen.length && words.length > 0 && (
        <p role="status" className="text-dense text-text-secondary">
          No {noun} match "{find}".
        </p>
      )}
      {long && (
        <ShowMoreButton
          open={open}
          controls={id}
          more={`Show all ${options.length.toLocaleString("en")} ${noun}`}
          onToggle={() => {
            setOpen(!open);
            setFind("");
          }}
        />
      )}
    </div>
  );
}
