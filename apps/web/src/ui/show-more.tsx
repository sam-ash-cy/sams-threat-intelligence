import {
  type CSSProperties,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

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
