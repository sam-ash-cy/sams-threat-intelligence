import type { AdvisoryDraftReader } from "@sti/core";
import { EXAMPLE_SOURCE_ID, exampleItemSchema } from "./example-source.ts";

/**
 * The Advisory draft reader for the made-up example Source, so
 * tests can run the whole pipeline: Sync, store, merge, match. A real
 * adapter's reader looks the same: validate the stored payload, then map it.
 */

export const exampleAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: EXAMPLE_SOURCE_ID,
  origin: "other",
  read({ payload }) {
    const item = exampleItemSchema.parse(payload);
    return {
      aliases: [item.id, ...item.aliases],
      title: item.summary,
      description: null,
      scores: [],
      publishedAt: new Date(item.published),
      modifiedAt: new Date(item.modified),
      exploitedAt: null,
      affected: [
        {
          identifier: {
            kind: "package",
            ecosystem: item.package.ecosystem,
            name: item.package.name,
          },
          versions: null,
        },
      ],
      references: [],
    };
  },
};
