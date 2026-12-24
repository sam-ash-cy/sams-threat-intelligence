import { z } from "zod";
import type {
  AdvisoryDraftReader,
  AffectedProduct,
  CvssScore,
  CvssVersion,
  DraftRemediation,
  RemediationKind,
} from "../../../merge/advisory-draft.ts";
import type { AdvisoryReference } from "../../../merge/advisory-reference.ts";
import { CVE_ID_PATTERN, cweIdsIn, parseSourceDate } from "../read-source-fields.ts";
import { cisaIcsCsafSource, siemensCsafSource } from "./csaf-source.ts";
import { packageFromPurl } from "./package-from-purl.ts";

/**
 * Reads a stored CSAF Source Record (one CVE of one CSAF document, see
 * `readCsafDocument`) into an Advisory draft (ADR-0026, ADR-0046).
 *
 * - The CVE is the only Alias: the document's tracking ID names a whole
 *   document of many CVEs, so it would merge them into one Advisory.
 * - Affected products become CPE or package Identifiers from their
 *   `product_identification_helper`; a product with only a name gives none.
 * - CVSS scores are kept; they rank last, after every other Source (ADR-0007).
 * - The document's own links are Advisory references; vendor-fix remediation
 *   links are Patch references (ADR-0033). The remediations themselves, with
 *   the names of the affected products they name, are read for the page.
 */

/** CSAF 2.0's remediation categories; any other is left out. */
const REMEDIATION_KIND: Record<string, RemediationKind> = {
  vendor_fix: "vendor-fix",
  workaround: "workaround",
  mitigation: "mitigation",
  no_fix_planned: "no-fix-planned",
  none_available: "none-available",
};

const text = z.string();
const score = (version: z.ZodType<string>) =>
  z.looseObject({ version, baseScore: z.number().min(0).max(10), vectorString: text.max(300) });

const csafPayloadSchema = z.looseObject({
  document: z.looseObject({
    trackingId: text,
    title: text,
    initialReleaseDate: text,
    currentReleaseDate: text,
    references: z.array(z.looseObject({ url: text, category: text.optional() })),
  }),
  vulnerability: z.looseObject({
    cve: z.string().regex(CVE_ID_PATTERN),
    title: text.optional().catch(undefined),
    release_date: text.optional().catch(undefined),
    notes: z
      .array(z.looseObject({ category: text, text }))
      .optional()
      .catch(undefined),
    scores: z
      .array(
        z.looseObject({
          cvss_v2: score(z.literal("2.0")).optional().catch(undefined),
          cvss_v3: score(z.enum(["3.0", "3.1"]))
            .optional()
            .catch(undefined),
          cvss_v4: score(z.literal("4.0")).optional().catch(undefined),
        }),
      )
      .optional()
      .catch(undefined),
    remediations: z
      .array(
        z.looseObject({
          category: text,
          details: text.optional().catch(undefined),
          url: text.optional().catch(undefined),
          product_ids: z.array(text).optional().catch(undefined),
        }),
      )
      .optional()
      .catch(undefined),
    references: z
      .array(z.looseObject({ url: text }))
      .optional()
      .catch(undefined),
    // CSAF 2.0 has one `cwe`; CSAF 2.1 a `cwes` list.
    cwe: z.looseObject({ id: text }).optional().catch(undefined),
    cwes: z
      .array(z.looseObject({ id: text }))
      .optional()
      .catch(undefined),
  }),
  products: z.array(
    z.looseObject({ productId: text, name: text, cpe: text.optional(), purl: text.optional() }),
  ),
});

export function createCsafAdvisoryDraftReader(sourceId: string): AdvisoryDraftReader {
  return {
    sourceId,
    origin: "other",
    read({ payload }) {
      const { document, vulnerability: v, products } = csafPayloadSchema.parse(payload);
      const scores: CvssScore[] = [];
      for (const set of v.scores ?? []) {
        for (const s of [set.cvss_v4, set.cvss_v3, set.cvss_v2]) {
          if (s === undefined || scores.some((x) => x.vector === s.vectorString)) continue;
          scores.push({
            version: s.version as CvssVersion,
            score: s.baseScore,
            vector: s.vectorString,
          });
        }
      }
      const affected: AffectedProduct[] = products.flatMap((p): AffectedProduct[] => {
        const found: AffectedProduct[] = [];
        if (p.cpe?.toLowerCase().startsWith("cpe:2.3:")) {
          found.push({ identifier: { kind: "cpe", cpe: p.cpe }, versions: p.name });
        }
        const pkg = p.purl === undefined ? null : packageFromPurl(p.purl);
        if (pkg !== null) found.push({ identifier: { kind: "package", ...pkg }, versions: p.name });
        return found;
      });
      const references: AdvisoryReference[] = [
        ...document.references
          .filter((r) => r.category === "self")
          .map((r): AdvisoryReference => ({ url: r.url, type: "advisory" })),
        ...(v.remediations ?? []).flatMap((r): AdvisoryReference[] =>
          r.url === undefined
            ? []
            : [{ url: r.url, type: r.category === "vendor_fix" ? "patch" : "other" }],
        ),
        ...(v.references ?? []).map((r): AdvisoryReference => ({ url: r.url, type: "other" })),
      ].filter((r) => r.url.startsWith("https://") || r.url.startsWith("http://"));
      const names = new Map(products.map((p) => [p.productId, p.name]));
      const remediations = (v.remediations ?? []).flatMap((r): DraftRemediation[] => {
        const kind = REMEDIATION_KIND[r.category];
        if (kind === undefined) return [];
        return [
          {
            kind,
            details: r.details ?? null,
            url: r.url ?? null,
            // Only affected products are stored, so an unaffected ID has no name here.
            products: (r.product_ids ?? []).flatMap((id) => names.get(id) ?? []),
          },
        ];
      });
      const note = (category: string) => v.notes?.find((n) => n.category === category)?.text;
      return {
        aliases: [v.cve],
        // Siemens titles a vulnerability with its CVE ID alone, which says nothing.
        title: v.title !== undefined && v.title !== v.cve ? v.title : document.title,
        description: note("description") ?? note("summary") ?? null,
        scores,
        publishedAt:
          parseSourceDate(v.release_date) ?? parseSourceDate(document.initialReleaseDate),
        modifiedAt: parseSourceDate(document.currentReleaseDate),
        exploitedAt: null,
        affected,
        references,
        weaknesses: cweIdsIn([v.cwe?.id, ...(v.cwes ?? []).map((c) => c.id)]).map((cweId) => ({
          cweId,
        })),
        remediations,
      };
    },
  };
}

export const siemensCsafAdvisoryDraftReader = createCsafAdvisoryDraftReader(siemensCsafSource.id);
export const cisaIcsCsafAdvisoryDraftReader = createCsafAdvisoryDraftReader(cisaIcsCsafSource.id);
