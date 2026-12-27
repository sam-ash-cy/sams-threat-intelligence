/**
 * The look of a text link, by where it stands. A link that looks like a button uses
 * `buttonClass`, and a link to another site `ExternalLink`.
 */
const LINK = {
  /** Under or beside a list: "See all", "Show more". Tall enough to tap. */
  action: "inline-flex min-h-target items-center font-semibold text-accent hover:underline",
  /** One of several names in a row, as search results. */
  listed: "inline-flex min-h-target items-center text-accent hover:underline",
  /** One of a few choices, the chosen one marked `aria-current`. */
  choice:
    "inline-flex min-h-target items-center text-accent hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-text",
  /** The name in a table row. */
  name: "font-semibold text-accent hover:underline",
  /** A record named in an Admin list. */
  record: "font-medium text-accent",
  /** Inside a sentence, where colour alone would not show it. */
  inline: "text-accent underline underline-offset-2",
  /** On the navy hero. */
  "on-navy": "underline underline-offset-4 hover:text-on-navy",
  /** On navy inside a sentence or a notice. */
  "on-navy-strong": "font-semibold text-on-navy underline underline-offset-2",
} as const;

export const linkClass = (kind: keyof typeof LINK = "inline") => LINK[kind];
