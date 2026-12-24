import { z } from "zod";
import type {
  AdvisoryDraftReader,
  AffectedProduct,
  CvssScore,
  CvssVersion,
} from "../../../merge/advisory-draft.ts";
import { referenceTypeFromTags } from "../../../merge/advisory-reference.ts";
import type { JsonValue } from "../../source.ts";
import { CVE_ID_PATTERN, cweIdsIn, englishText, parseSourceDate } from "../read-source-fields.ts";
import { NVD_SOURCE_ID } from "./nvd-source.ts";

/**
 * Reads a stored NVD API 2.0 vulnerability (`{ cve: … }`) into an Advisory
 * draft (ADR-0026). Rejected CVEs give null. Affected Products are the
 * vulnerable CPE matches of its configurations.
 */

const nvdMetric = z.looseObject({
  source: z.string(),
  type: z.enum(["Primary", "Secondary"]),
  cvssData: z.looseObject({ baseScore: z.number(), vectorString: z.string().optional() }),
});

const nvdSchema = z.looseObject({
  cve: z.looseObject({
    id: z.string().regex(CVE_ID_PATTERN),
    sourceIdentifier: z.string().optional(),
    published: z.string(),
    lastModified: z.string(),
    vulnStatus: z.string().optional(),
    descriptions: z.array(z.looseObject({ lang: z.string(), value: z.string() })).optional(),
    // Only CVSS lists are read: other metrics, such as CISA's `ssvcV203`, have another shape.
    metrics: z
      .looseObject({
        cvssMetricV40: z.array(nvdMetric).optional(),
        cvssMetricV31: z.array(nvdMetric).optional(),
        cvssMetricV30: z.array(nvdMetric).optional(),
        cvssMetricV2: z.array(nvdMetric).optional(),
      })
      .optional(),
    configurations: z
      .array(
        z.looseObject({
          nodes: z.array(
            z.looseObject({
              cpeMatch: z
                .array(z.looseObject({ vulnerable: z.boolean(), criteria: z.string() }))
                .optional(),
            }),
          ),
        }),
      )
      .optional(),
    references: z
      .array(
        z.looseObject({ url: z.string(), tags: z.array(z.string()).optional().catch(undefined) }),
      )
      .optional(),
    weaknesses: z
      .array(z.looseObject({ description: z.array(z.looseObject({ value: z.string() })) }))
      .optional()
      .catch(undefined),
  }),
});

const NVD_METRIC_VERSIONS = {
  cvssMetricV40: "4.0",
  cvssMetricV31: "3.1",
  cvssMetricV30: "3.0",
  cvssMetricV2: "2.0",
} as const satisfies Record<string, CvssVersion>;

export const nvdAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: NVD_SOURCE_ID,
  origin: "nvd",
  read({ payload }) {
    const { cve } = nvdSchema.parse(payload);
    if (cve.vulnStatus === "Rejected") return null;
    const scores: CvssScore[] = [];
    for (const [key, version] of Object.entries(NVD_METRIC_VERSIONS)) {
      for (const m of cve.metrics?.[key as keyof typeof NVD_METRIC_VERSIONS] ?? []) {
        scores.push({
          version,
          score: m.cvssData.baseScore,
          vector: m.cvssData.vectorString ?? null,
          // NVD relays the CNA's own score as "Secondary"; it ranks as the CVE record's.
          ...(m.type === "Secondary" && m.source === cve.sourceIdentifier
            ? { fromCveRecord: true }
            : {}),
        });
      }
    }
    const affected: AffectedProduct[] = [];
    for (const config of cve.configurations ?? []) {
      for (const node of config.nodes) {
        for (const match of node.cpeMatch ?? []) {
          if (!match.vulnerable) continue;
          const { criteria, vulnerable: _v, matchCriteriaId: _id, ...versions } = match;
          affected.push({
            identifier: { kind: "cpe", cpe: criteria },
            versions: versions as JsonValue,
          });
        }
      }
    }
    return {
      aliases: [cve.id],
      title: null,
      description: englishText(cve.descriptions),
      scores,
      publishedAt: parseSourceDate(cve.published),
      modifiedAt: parseSourceDate(cve.lastModified),
      exploitedAt: null,
      affected,
      references: (cve.references ?? []).map((r) => ({
        url: r.url,
        type: referenceTypeFromTags(r.tags ?? []),
      })),
      weaknesses: cweIdsIn(
        (cve.weaknesses ?? []).flatMap((w) => w.description.map((d) => d.value)),
      ).map((cweId) => ({ cweId })),
    };
  },
};
