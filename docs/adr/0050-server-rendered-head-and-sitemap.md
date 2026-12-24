# Search engines get a server-rendered `<head>` and a sitemap; the body stays a browser app

Status: Accepted. Refines ADR-0016 (the server fills in titles and descriptions) and keeps ADR-0038's stack.

## Context

The website is rendered in the browser. Google renders JavaScript, but link previews and many crawlers read only the HTML they are sent, and the brief asks for SEO titles, descriptions, sitemaps and structured data.

## Decision

- **Hono serves `index.html` with each route's `<head>` filled in from the database:** title, description, canonical URL, Open Graph tags, and JSON-LD for Products, Categories and Advisories. Category SEO fields come from ADR-0039. The body is the same browser app.
- **No network calls:** the `<head>` reads only our database, like every page (ADR-0008).
- **`/sitemap.xml`** is an index of sitemaps (Products, Vendors, active Categories, Advisories and threat profiles in pages of up to 50,000 URLs), built from the database with `lastmod` from `updated_at` (a threat profile's Source modified time, left out when it gives none), and cached until the next Sync.
- **`/robots.txt`.** Inactive or empty Categories, search pages and Following are `noindex`.
- **Until the public launch, everything is `noindex` and robots disallows all,** set by one environment switch the launch flips (ADR-0031, ADR-0055).

## Considered options

- **Next.js or another server-rendering framework.** Rejected (ADR-0038).
- **TanStack Start.** The same router with server rendering; revisit only if search traffic shows `<head>` tags are not enough.
- **Prerender every page to static HTML.** Rejected: thousands of pages change at every Sync.

## Security

Every value placed in the `<head>` is escaped for HTML, and JSON-LD is serialised with `<` escaped so text cannot close the script tag (ADR-0022).
