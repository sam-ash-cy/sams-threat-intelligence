# Public Suggestions: Products, Identifiers, feeds and corrections, with nothing kept about the sender

Status: Accepted. Widens ADR-0015's and ADR-0016's "Suggest a Product" and fills in ADR-0022's Suggestion controls. Accepting goes through ADR-0051's Catalog editor.

## Context

ADR-0015 lets Visitors Suggest a Product into the Admin's review queue, behind rate limits and a spam trap. ADR-0016 sketches `/suggest` as a name and kind, a live Identifier lookup, and a link when the Product is already tracked. In practice the Catalog also needs Identifiers, feeds and fixes to tracked Products, and the Admin needs a way from a Suggestion to the change.

## Decision

- **`/suggest` takes four kinds:** a new Product, or an Identifier, feed or correction for a tracked Product, named by its slug. Each has a Product name of up to 100 characters and optional details of up to 2,000. No control characters but tabs and newlines; zod checks every field (ADR-0022).
- **Nothing about the sender:** no email, name, IP address or user agent is asked for or stored. The per-IP rate limit (`limitRequestsPerIp`, 3 a minute, ADR-0055) keeps its key only until the window ends.
- **`POST /api/suggestions`** is the one public write. It accepts only `application/json`, so another site's form cannot send it without a CORS preflight; bodies over 8 KiB are refused; answers are `no-store`.
- **A spam trap:** the hidden `website` field. When it is filled the answer is the same "received", and nothing is kept.
- **A capped queue:** at most 500 Suggestions wait at once; past that new ones answer 429 until the Admin works through the queue, so a flood cannot fill the database.
- **Already tracked:** a new Product whose name (any case) or slug is in the Catalog is not queued; the answer links to its page.
- **The Admin decides in `/admin`:** Accept records the decision and opens the Catalog editor on the tracked Product, or on a new Product's YAML with the suggested name, so the change itself is saved through the `catalog:load` checks. Reject only records it. Each decision is one `admin_audit` row with the kind, slug and decision, never the Visitor's text.
- **Visitor text is shown only as plain text** in the Admin area: never HTML, never a link.
- `/suggest` is never indexed (ADR-0050).

## Considered options

- **Apply an accepted Suggestion automatically.** Rejected: a Suggestion is free text, and every Catalog change must pass the importer's checks with the Admin's eye on it.
- **An email field to reply to the sender.** Rejected: it is personal data, and ADR-0015 keeps the server free of it until accounts exist.
- **The live Identifier lookup of ADR-0016** (NVD CPE, OSV packages, CVE names). Left for later: it calls outside services from Visitor input and needs its own limits.

## Consequences

Decided Suggestions stay in `suggestions` with their decision. The Admin's queue shows only the waiting ones.
