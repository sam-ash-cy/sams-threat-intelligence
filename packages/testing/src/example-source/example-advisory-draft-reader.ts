import type { AdvisoryDraftReader } from "@sti/core";
import { z } from "zod";
import { EXAMPLE_SOURCE_ID } from "./example-source.ts";

/**
 * The Advisory draft reader for the made-up example Source (ADR-0026), so
 * tests can run the whole pipeline: Sync, store, merge, match. A real
 * adapter's reader looks the same: validate the stored payload, then map it.
 */

const itemSchema = z.object({
  id: z.string().min(1),
  aliases: z.array(z.string()),
  summary: z.string(),
  package: z.object({ ecosystem: z.string(), name: z.string() }),
  published: z.iso.datetime(),
  modified: z.iso.datetime(),
});

export const exampleAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: EXAMPLE_SOURCE_ID,
  origin: "other",
  read({ payload }) {
    const item = itemSchema.parse(payload);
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
