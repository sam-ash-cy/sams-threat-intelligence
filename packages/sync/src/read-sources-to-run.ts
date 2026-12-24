import { createProductFeedSource, type Logger, type Source, silentLogger } from "@sti/core";
import { type Database, readCatalogFeeds } from "@sti/db";
import { registeredSources } from "./registered-sources.ts";

/**
 * The Sources to run: every registered Source, then one feed Source for each
 * RSS or Atom feed in the Catalog, Products' and Categories' (ADR-0012, ADR-0042). Read when the server starts or
 * `bun run sync` runs, so a feed added to the Catalog is picked up then.
 *
 * A feed URL the fetch layer would refuse (the Catalog loader already checks
 * them), or a second spelling of a feed already listed, is left out and
 * logged, rather than stopping every other Source.
 */
export async function readSourcesToRun(
  db: Database,
  log: Logger = silentLogger,
): Promise<Source[]> {
  const sources: Source[] = [...registeredSources()];
  const ids = new Set(sources.map((s) => s.id));
  for (const feed of await readCatalogFeeds(db)) {
    const owner = feed.productSlug ?? `Categories (${feed.publisher ?? feed.url})`;
    let source: Source;
    try {
      source = createProductFeedSource(feed);
    } catch (error) {
      log.warn(`Feed of ${owner} left out: ${(error as Error).message}`);
      continue;
    }
    // Two spellings of one URL (`PHP.net` and `php.net`) would share an ID,
    // and with it a lease, an ETag and their records: keep the first only.
    if (ids.has(source.id)) {
      log.warn(`Feed of ${owner} left out: it is the same feed as ${source.id}`);
      continue;
    }
    ids.add(source.id);
    sources.push(source);
  }
  return sources;
}
