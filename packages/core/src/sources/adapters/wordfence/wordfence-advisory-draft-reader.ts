import { z } from "zod";
import type { AdvisoryDraftReader, AffectedProduct } from "../../../merge/advisory-draft.ts";
import type { JsonValue } from "../../source.ts";
import { parseSourceDate } from "../read-source-fields.ts";
import { WORDFENCE_SOURCE_ID } from "./wordfence-source.ts";

/**
 * Reads a stored Wordfence Intelligence record into an Advisory draft
 * (ADR-0026). Informational records (not a vulnerability) give null.
 * Plugins and themes are named by slug; WordPress core by its CPE, which the
 * Catalog's WordPress Product lists.
 */

const WORDPRESS_CORE_CPE = "cpe:2.3:a:wordpress:wordpress:*:*:*:*:*:*:*:*";

const wordfenceSchema = z.looseObject({
  id: z.string(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  informational: z.boolean().nullish(),
  cve: z.string().nullish(),
  cvss: z.looseObject({ vector: z.string().nullish(), score: z.number().nullish() }).nullish(),
  software: z
    .array(
      z.looseObject({
        type: z.string(),
        slug: z.string().nullish(),
        affected_versions: z.unknown().optional(),
        patched_versions: z.unknown().optional(),
      }),
    )
    .nullish(),
  references: z.array(z.string()).nullish(),
  published: z.string().nullish(),
  updated: z.string().nullish(),
});

function identifierOf(
  type: string,
  slug: string | null | undefined,
): AffectedProduct["identifier"] | null {
  if (type === "core") return { kind: "cpe", cpe: WORDPRESS_CORE_CPE };
  if (!slug) return null;
  if (type === "plugin") return { kind: "wordpress-plugin", slug };
  if (type === "theme") return { kind: "wordpress-theme", slug };
  return null;
}

export const wordfenceAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: WORDFENCE_SOURCE_ID,
  origin: "wordfence",
  read({ payload }) {
    const record = wordfenceSchema.parse(payload);
    if (record.informational === true) return null;
    const score = record.cvss?.score;
    const vector = record.cvss?.vector ?? null;
    return {
      aliases: [record.id, ...(record.cve ? [record.cve] : [])],
      title: record.title ?? null,
      description: record.description ?? null,
      scores:
        score === null || score === undefined
          ? []
          : [{ version: vector?.startsWith("CVSS:3.0/") ? "3.0" : "3.1", score, vector }],
      publishedAt: parseSourceDate(record.published),
      modifiedAt: parseSourceDate(record.updated ?? record.published),
      exploitedAt: null,
      affected: (record.software ?? []).flatMap((s): AffectedProduct[] => {
        const identifier = identifierOf(s.type, s.slug);
        return identifier === null
          ? []
          : [
              {
                identifier,
                versions: {
                  affected: s.affected_versions ?? null,
                  patched: s.patched_versions ?? null,
                } as JsonValue,
              },
            ];
      }),
      // Wordfence gives bare URLs, so every reference is Other (ADR-0033).
      references: (record.references ?? []).map((url) => ({ url, type: "other" })),
    };
  },
};
