# Plain header search, toasts, no public Admin hints, and rewritten privacy and terms pages

Status: Accepted. Supersedes the ⌘K search palette of ADR-0074's header, and part of ADR-0077 (the notice's order, the contact address and where the NVD notice is shown).

## Context

The owner's review found that the search boxes looked broken (typed text was white on white in the hero), the header search opened a modal instead of searching, focus drew two boxes, and the menu button went white on hover with a white icon. `/api/search` took about a second warm. There was no feedback after an action. Visitors could read about the Admin on several pages. The privacy notice and terms read as informal, the NVD notice sat in every page's footer, and the privacy contact was fixed in code.

## Decision

- **Every search box is a plain, controlled form field** that shows what is typed and opens `/search?q=` on Enter. The header has one inline navy field (in the menu drawer below 768 px); `/` focuses it. The ⌘K palette and the `cmdk` dependency are removed.
- **One focus ring.** Text fields draw the focus ring over their border, not around it.
- **Search is fast.** The lookup of an Advisory by ID or Alias is two index lookups joined by `UNION ALL`, not an `OR` across a join, which made Postgres scan every Advisory.
- **Toasts.** A small house toast stack at the bottom right (polite live region, up to three, 4 s, Dismiss) confirms follow, unfollow, copy, downloads, a sent suggestion and Admin saves, decisions and syncs, and reports failed actions.
- **No public hint of the Admin.** No link, text or record row a visitor sees names the Admin. `/admin` still works and stays `noindex`; robots.txt does not name it.
- **The privacy notice follows the ICO's order** for the right to be informed: who we are, what we collect and why (with the lawful basis), how long we keep it, who we share it with, international transfers, your rights, how to complain, contact. It leaves out rows about the operator's own data and drops the "Changes" section.
- **The privacy contact is `PRIVACY_CONTACT_EMAIL`**, validated by `loadEnv`, falling back to `privacy@` the site's domain. The server gives it to the website in a `privacy-contact` meta tag. The launch check fails if it is not on the site's domain.
- **The terms of use** cover acceptance, the service, no warranty, not security advice, liability (never excluding death or personal injury from negligence, or fraud), acceptable use, third-party data and licences, intellectual property, suspension, contact and the law of England and Wales.
- **The NVD notice** ("This product uses the NVD API but is not endorsed or certified by the NVD.") is shown once on `/about`, in the data sources section, and in the terms' third-party data section, which the NVD terms of use allow; no longer in the footer or on each Advisory.
- **No middle dots (·)** between items; spacing separates them.

## Considered options

- **Keep the ⌘K palette beside an inline field.** Rejected: two ways to search in the header, and the owner asked for a plain search.
- **A trigram index or a stored tsvector column for search.** Not needed now: with the ID lookup fixed, the measured warm time is within the target. Revisit if word search grows slow.
- **A toast library.** Rejected: a few lines of house code do it without a new dependency.
