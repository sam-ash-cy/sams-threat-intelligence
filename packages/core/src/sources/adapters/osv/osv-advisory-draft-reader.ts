import { z } from "zod";
import type { AdvisoryDraftReader, AffectedProduct } from "../../../merge/advisory-draft.ts";
import { referenceTypeFromTags } from "../../../merge/advisory-reference.ts";
import type { JsonValue } from "../../source.ts";
import { parseSourceDate } from "../read-source-fields.ts";
import { OSV_SOURCE_ID } from "./osv-source.ts";

/**
 * Reads a stored OSV record into an Advisory draft (ADR-0026). Withdrawn
 * records give null. OSV publishes CVSS vectors but no base scores, so no
 * scores are read; other Sources supply them.
 */

const osvSchema = z.looseObject({
  id: z.string(),
  modified: z.string().optional(),
  published: z.string().optional(),
  withdrawn: z.string().optional(),
  aliases: z.array(z.string()).nullish(),
  summary: z.string().optional(),
  details: z.string().optional(),
  affected: z
    .array(
      z.looseObject({
        package: z.looseObject({ ecosystem: z.string(), name: z.string() }).optional(),
        ranges: z.unknown().optional(),
        versions: z.unknown().optional(),
      }),
    )
    .nullish(),
  references: z
    .array(z.looseObject({ url: z.string(), type: z.string().optional().catch(undefined) }))
    .nullish(),
});

export const osvAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: OSV_SOURCE_ID,
  origin: "osv",
  read({ payload }) {
    const osv = osvSchema.parse(payload);
    if (osv.withdrawn !== undefined) return null;
    return {
      // `aliases` only: `related` names different vulnerabilities (ADR-0007).
      aliases: [...new Set([osv.id, ...(osv.aliases ?? [])])],
      title: osv.summary ?? null,
      description: osv.details ?? null,
      scores: [],
      publishedAt: parseSourceDate(osv.published),
      modifiedAt: parseSourceDate(osv.modified),
      exploitedAt: null,
      affected: (osv.affected ?? []).flatMap((a): AffectedProduct[] =>
        a.package === undefined
          ? []
          : [
              {
                identifier: {
                  kind: "package",
                  // "Debian:12" and the like name one release of an ecosystem.
                  ecosystem: a.package.ecosystem.split(":")[0] as string,
                  name: a.package.name,
                },
                versions: { ranges: a.ranges ?? null, versions: a.versions ?? null } as JsonValue,
              },
            ],
      ),
      references: (osv.references ?? []).map((r) => ({
        url: r.url,
        type: referenceTypeFromTags(r.type === undefined ? [] : [r.type]),
      })),
    };
  },
};
