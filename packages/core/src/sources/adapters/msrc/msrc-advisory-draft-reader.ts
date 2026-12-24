import { z } from "zod";
import {
  ADVISORY_DRAFT_LIMITS,
  type AdvisoryDraftReader,
  type CvssScore,
  type CvssVersion,
  type DraftRemediation,
  type RemediationKind,
} from "../../../merge/advisory-draft.ts";
import type { AdvisoryReference } from "../../../merge/advisory-reference.ts";
import { htmlToPlainText } from "../product-feeds/html-to-plain-text.ts";
import { CVE_ID_PATTERN, cweIdsIn, parseSourceDate } from "../read-source-fields.ts";
import { MSRC_SOURCE_ID } from "./msrc-source.ts";

/**
 * Reads a stored MSRC Source Record (one CVE of one CVRF month, see
 * `readMsrcDocument`) into an Advisory draft (ADR-0026, ADR-0046).
 *
 * - Affected products become CPE Identifiers from `FullProductName`'s CPEs.
 * - The description is the "Description" note (CVRF note type 2), as plain text.
 * - Published and modified come from the vulnerability's revision history.
 * - CVSS scores are kept; they rank last, after every other Source (ADR-0007).
 * - Vendor-fix remediation links (type 2) are Patch references, and the CVE's
 *   page in the Security Update Guide is an Advisory reference (ADR-0033).

 * - Remediations are read for the page, one per kind, text and link, with the
 *   names of the affected products they apply to.
 */

/** CVRF's note type for a description, and remediation type for a vendor fix. */
const DESCRIPTION_NOTE = 2;
const VENDOR_FIX = 2;
/**
 * CVRF remediation types. Type 3 ("None Available") is left out: MSRC uses it
 * for "Release Notes" links, which are not a statement that no fix exists.
 */
const REMEDIATION_KIND: Record<number, RemediationKind> = {
  0: "workaround",
  1: "mitigation",
  2: "vendor-fix",
  4: "no-fix-planned",
};

const cvrfText = z.looseObject({ Value: z.string() }).nullish().catch(undefined);

const msrcPayloadSchema = z.looseObject({
  documentId: z.string(),
  vulnerability: z.looseObject({
    CVE: z.string().regex(CVE_ID_PATTERN),
    Title: cvrfText,
    Notes: z
      .array(z.looseObject({ Type: z.number(), Value: z.string().nullish() }))
      .nullish()
      .catch(undefined),
    CVSSScoreSets: z
      .array(z.looseObject({ BaseScore: z.number().min(0).max(10), Vector: z.string().max(300) }))
      .nullish()
      .catch(undefined),
    Remediations: z
      .array(
        z.looseObject({
          Type: z.number(),
          URL: z.string().nullish(),
          Description: cvrfText,
          ProductID: z.array(z.string()).nullish().catch(undefined),
          FixedBuild: z.string().nullish().catch(undefined),
        }),
      )
      .nullish()
      .catch(undefined),
    RevisionHistory: z
      .array(z.looseObject({ Date: z.string() }))
      .nullish()
      .catch(undefined),
    CWE: z
      .array(z.looseObject({ ID: z.string() }))
      .nullish()
      .catch(undefined),
  }),
  products: z.array(
    z.looseObject({ productId: z.string(), name: z.string(), cpe: z.string().optional() }),
  ),
});

function cvssVersion(vector: string): CvssVersion | null {
  const prefix = /^CVSS:(3\.0|3\.1|4\.0)\//.exec(vector)?.[1];
  return (prefix as CvssVersion | undefined) ?? null;
}

export const msrcAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: MSRC_SOURCE_ID,
  origin: "other",
  read({ payload }) {
    const { vulnerability: v, products } = msrcPayloadSchema.parse(payload);
    const scores: CvssScore[] = [];
    for (const set of v.CVSSScoreSets ?? []) {
      const version = cvssVersion(set.Vector);
      if (version === null || scores.some((s) => s.vector === set.Vector)) continue;
      scores.push({ version, score: set.BaseScore, vector: set.Vector });
    }
    const revisions = (v.RevisionHistory ?? [])
      .map((r) => parseSourceDate(r.Date))
      .filter((d): d is Date => d !== null && d.getUTCFullYear() > 1)
      .sort((a, b) => a.getTime() - b.getTime());
    const description = v.Notes?.find((n) => n.Type === DESCRIPTION_NOTE)?.Value;
    const references: AdvisoryReference[] = [
      {
        url: `https://msrc.microsoft.com/update-guide/vulnerability/${encodeURIComponent(v.CVE)}`,
        type: "advisory",
      },
      ...(v.Remediations ?? []).flatMap((r): AdvisoryReference[] =>
        r.URL?.startsWith("https://") || r.URL?.startsWith("http://")
          ? [{ url: r.URL, type: r.Type === VENDOR_FIX ? "patch" : "other" }]
          : [],
      ),
    ];
    const names = new Map(products.map((p) => [p.productId, p.name]));
    // MSRC repeats a fix once per product, so the same text and link are listed once.
    const remediations = new Map<string, DraftRemediation & { products: string[] }>();
    for (const r of v.Remediations ?? []) {
      const kind = REMEDIATION_KIND[r.Type];
      if (kind === undefined) continue;
      // Workaround and mitigation texts are HTML, like the Notes.
      const description = htmlToPlainText(r.Description?.Value ?? "", {
        maxLength: ADVISORY_DRAFT_LIMITS.remediationDetailsLength,
      }).trim();
      const details =
        [
          /^\d+$/.test(description) ? `KB${description}` : description,
          r.FixedBuild ? `Fixed build ${r.FixedBuild}` : "",
        ]
          .filter((part) => part !== "")
          .join(". ") || null;
      const url = r.URL || null;
      const key = JSON.stringify([kind, details, url]);
      const entry = remediations.get(key) ?? { kind, details, url, products: [] };
      remediations.set(key, entry);
      for (const id of r.ProductID ?? []) {
        const name = names.get(id);
        if (name !== undefined && !entry.products.includes(name)) entry.products.push(name);
      }
    }
    return {
      aliases: [v.CVE],
      title: v.Title?.Value ?? null,
      description: description
        ? htmlToPlainText(description, { maxLength: ADVISORY_DRAFT_LIMITS.descriptionLength })
        : null,
      scores,
      publishedAt: revisions[0] ?? null,
      modifiedAt: revisions.at(-1) ?? null,
      exploitedAt: null,
      affected: products.flatMap((p) =>
        p.cpe?.toLowerCase().startsWith("cpe:2.3:")
          ? [{ identifier: { kind: "cpe" as const, cpe: p.cpe }, versions: p.name }]
          : [],
      ),
      references,
      weaknesses: cweIdsIn((v.CWE ?? []).map((c) => c.ID)).map((cweId) => ({ cweId })),
      remediations: [...remediations.values()],
    };
  },
};
