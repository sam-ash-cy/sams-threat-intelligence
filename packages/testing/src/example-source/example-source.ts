import {
  daysBefore,
  defaultFeedTerms,
  type Source,
  type SourceRecordDraft,
  type SyncCursor,
} from "@sti/core";
import { z } from "zod";

/**
 * A made-up Source for tests. It is not a real provider
 * and nothing runs it outside tests. It is shaped like a typical aggregator
 * API: a paged "changes since" endpoint with JSON items, so it exercises the
 * whole Sync pipeline end to end against the fixtures beside it.
 *
 *   GET https://api.example-advisories.test/v1/changes?since=<ISO date>&page=<n>
 */

export const EXAMPLE_SOURCE_ID = "example";
export const EXAMPLE_SOURCE_HOST = "api.example-advisories.test";

/** One item as the Source gives it, and as it is stored. */
export const exampleItemSchema = z.object({
  id: z.string().min(1),
  aliases: z.array(z.string()),
  summary: z.string(),
  package: z.object({ ecosystem: z.string(), name: z.string() }),
  published: z.iso.datetime(),
  modified: z.iso.datetime(),
});

const pageSchema = z.object({
  items: z.array(exampleItemSchema),
  next_page: z.number().int().positive().nullable(),
});

const cursorSchema = z.object({ since: z.iso.datetime() });

/** The first Sync asks for this much history (real windowed Sources use 365 days). */
const FIRST_SYNC_DAYS = 365;

export function exampleChangesUrl(since: string, page: number): string {
  const url = new URL(`https://${EXAMPLE_SOURCE_HOST}/v1/changes`);
  url.searchParams.set("since", since);
  url.searchParams.set("page", String(page));
  return url.href;
}

export const exampleSource: Source = {
  id: EXAMPLE_SOURCE_ID,
  route: "aggregator",
  key: "optional",
  keyPlacement: { header: "x-api-key" },
  rateLimit: { requests: 10, perSeconds: 1 },
  allowedHosts: [EXAMPLE_SOURCE_HOST],
  attribution: {
    name: "Example Advisories (test only)",
    homepage: "https://example-advisories.test/",
    termsUrl: "https://example-advisories.test/terms",
    licence: "CC0-1.0",
  },
  terms: {
    ...defaultFeedTerms("example-advisories.test"),
    review: "reviewed",
  },
  async *sync({ cursor, request, now }) {
    const parsedCursor = cursorSchema.safeParse(cursor);
    const since = parsedCursor.success
      ? parsedCursor.data.since
      : daysBefore(now, FIRST_SYNC_DAYS).toISOString();
    let newest = since;
    let page: number | null = 1;
    while (page !== null) {
      const body = pageSchema.parse((await request.fetch(exampleChangesUrl(since, page))).json());
      for (const item of body.items) {
        if (item.modified > newest) newest = item.modified;
        const draft: SourceRecordDraft = {
          sourceId: EXAMPLE_SOURCE_ID,
          externalId: item.id,
          payload: item,
          modifiedAt: new Date(item.modified),
        };
        yield draft;
      }
      page = body.next_page;
    }
    const next: SyncCursor = { since: newest };
    return next;
  },
};

/** Reads one of the fixtures beside this file. */
export async function readExampleFixture(name: string): Promise<unknown> {
  return Bun.file(`${import.meta.dir}/fixtures/${name}`).json();
}
