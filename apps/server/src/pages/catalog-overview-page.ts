import { html } from "hono/html";
import type { CategoryWithProducts } from "../read-catalog-overview.ts";

/**
 * A plain placeholder page that lists the Catalog, so the local server shows
 * something real while the proper website (ADR-0016) is built in apps/web.
 * Hono's `html` template escapes every value, so catalog text cannot inject
 * markup (ADR-0022).
 */
export function renderCatalogOverviewPage(categories: readonly CategoryWithProducts[]) {
  const productCount = new Set(categories.flatMap((c) => c.products.map((p) => p.slug))).size;
  return html`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Sam's Threat Intelligence (local)</title>
    <style>
      body { font-family: system-ui, sans-serif; max-width: 48rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; color: #1a1a1a; }
      h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
      .note { color: #555; margin-top: 0; }
      section { border-top: 1px solid #ddd; padding: 0.75rem 0; }
      h2 { font-size: 1.1rem; margin: 0 0 0.25rem; }
      ul { margin: 0; padding-left: 1.25rem; }
      .empty { color: #777; font-style: italic; }
      @media (prefers-color-scheme: dark) { body { background: #111; color: #eee; } .note, .empty { color: #aaa; } section { border-color: #333; } }
    </style>
  </head>
  <body>
    <h1>Sam's Threat Intelligence</h1>
    <p class="note">
      Local test server. ${categories.length} Categories, ${productCount} Products loaded from the Catalog.
      JSON: <a href="/api/catalog">/api/catalog</a> · health: <a href="/health">/health</a>
    </p>
    ${
      categories.length === 0
        ? html`<p class="empty">The Catalog is empty. Run <code>bun run catalog:load</code>.</p>`
        : categories.map(
            (category) => html`<section>
        <h2>${category.name}</h2>
        ${
          category.products.length === 0
            ? html`<p class="empty">No Products yet.</p>`
            : html`<ul>
                ${category.products.map((product) => html`<li>${product.name}</li>`)}
              </ul>`
        }
      </section>`,
          )
    }
  </body>
</html>`;
}
