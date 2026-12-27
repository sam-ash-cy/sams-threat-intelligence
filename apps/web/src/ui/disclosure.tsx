import { type ReactNode, useState } from "react";

const LOOK = {
  /** A line in the text's own colour. */
  plain: { box: "text-dense", summary: "min-h-target" },
  /** A side detail, such as the technical fields under a row. */
  quiet: { box: "text-dense", summary: "text-text-secondary" },
  /** In a table cell: looks like the links beside it. */
  link: { box: "", summary: "inline-flex min-h-target items-center text-accent" },
  /** A box of its own under a list. */
  boxed: {
    box: "rounded-control border border-hairline p-3 text-dense",
    summary: "min-h-target",
  },
  /** The last part of a page, under a line. */
  section: { box: "border-hairline border-t pt-4", summary: "" },
} as const;

/** Content folded away under one line that opens it. */
export function Disclosure({
  summary,
  look = "quiet",
  lazy = false,
  children,
}: {
  summary: ReactNode;
  look?: keyof typeof LOOK;
  /** Draw the content only once it is opened, when drawing it loads data. */
  lazy?: boolean;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className={LOOK[look].box}
      onToggle={lazy ? (event) => event.currentTarget.open && setOpened(true) : undefined}
    >
      <summary className={`cursor-pointer ${LOOK[look].summary}`}>{summary}</summary>
      {(!lazy || opened) && <div className="mt-2">{children}</div>}
    </details>
  );
}
