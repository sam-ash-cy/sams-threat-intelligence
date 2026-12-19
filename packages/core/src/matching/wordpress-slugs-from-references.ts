/**
 * WordPress plugin and theme slugs named by reference links in CVE records
 * (ADR-0005): `plugins.trac.wordpress.org/browser/<slug>/...` or
 * `wordpress.org/plugins/<slug>/` (and the same for themes). The host must be
 * exactly one of these, so `wordpress.org.example.com` or a path that merely
 * contains "wordpress.org" never count.
 */

export interface WordPressSlugs {
  readonly plugins: readonly string[];
  readonly themes: readonly string[];
}

const SLUG = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** Directory pages on wordpress.org, not plugin or theme slugs. */
const DIRECTORY_PAGES = new Set([
  "browse",
  "tags",
  "tag",
  "search",
  "developers",
  "author",
  "commercial",
  "getting-started",
]);

function slugAfter(segments: readonly string[], prefix: readonly string[]): string | null {
  if (segments.length <= prefix.length) return null;
  if (!prefix.every((p, i) => segments[i] === p)) return null;
  const slug = (segments[prefix.length] ?? "").toLowerCase();
  return SLUG.test(slug) && slug.length <= 200 && !DIRECTORY_PAGES.has(slug) ? slug : null;
}

export function wordpressSlugsFromReferences(references: readonly string[]): WordPressSlugs {
  const plugins = new Set<string>();
  const themes = new Set<string>();
  for (const reference of references) {
    let url: URL;
    try {
      url = new URL(reference);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const segments = url.pathname.split("/").filter((s) => s !== "");
    let slug: string | null;
    switch (host) {
      case "plugins.trac.wordpress.org":
        slug = slugAfter(segments, ["browser"]);
        if (slug !== null) plugins.add(slug);
        break;
      case "themes.trac.wordpress.org":
        slug = slugAfter(segments, ["browser"]);
        if (slug !== null) themes.add(slug);
        break;
      case "wordpress.org":
      case "www.wordpress.org":
        slug = slugAfter(segments, ["plugins"]);
        if (slug !== null) plugins.add(slug);
        slug = slugAfter(segments, ["themes"]);
        if (slug !== null) themes.add(slug);
        break;
    }
  }
  return { plugins: [...plugins].sort(), themes: [...themes].sort() };
}
