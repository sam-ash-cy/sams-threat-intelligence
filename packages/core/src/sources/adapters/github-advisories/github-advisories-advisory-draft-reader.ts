import { z } from "zod";
import type {
  AdvisoryDraftReader,
  AffectedProduct,
  CvssScore,
} from "../../../merge/advisory-draft.ts";
import { cweIdsIn, parseSourceDate } from "../read-source-fields.ts";
import { GITHUB_ADVISORIES_SOURCE_ID } from "./github-advisories-source.ts";

/**
 * Reads a stored GitHub Advisory Database advisory (REST API) into an
 * Advisory draft (ADR-0026). Withdrawn advisories give null. GitHub's
 * ecosystem names are changed to OSV's, which the Catalog uses.
 */

const GITHUB_TO_OSV_ECOSYSTEM: Record<string, string> = {
  actions: "GitHub Actions",
  composer: "Packagist",
  erlang: "Hex",
  go: "Go",
  maven: "Maven",
  npm: "npm",
  nuget: "NuGet",
  pip: "PyPI",
  pub: "Pub",
  rubygems: "RubyGems",
  rust: "crates.io",
  swift: "SwiftURL",
};

const githubScore = z
  .looseObject({ vector_string: z.string().nullable(), score: z.number().nullable() })
  .nullish();

const githubSchema = z.looseObject({
  ghsa_id: z.string(),
  cve_id: z.string().nullish(),
  summary: z.string().nullish(),
  description: z.string().nullish(),
  identifiers: z.array(z.looseObject({ type: z.string(), value: z.string() })).optional(),
  references: z.array(z.string()).nullish(),
  source_code_location: z.string().nullish(),
  published_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  withdrawn_at: z.string().nullish(),
  vulnerabilities: z
    .array(
      z.looseObject({
        package: z.looseObject({ ecosystem: z.string(), name: z.string() }).nullish(),
        vulnerable_version_range: z.string().nullish(),
      }),
    )
    .nullish(),
  cvss_severities: z.looseObject({ cvss_v3: githubScore, cvss_v4: githubScore }).nullish(),
  cwes: z
    .array(z.looseObject({ cwe_id: z.string().nullish() }))
    .nullish()
    .catch(undefined),
});

/** `https://github.com/owner/repo` → `owner/repo`; anything else → null. */
function githubRepo(url: string | null | undefined): string | null {
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url ?? "");
  return match?.[1] ?? null;
}

export const githubAdvisoriesAdvisoryDraftReader: AdvisoryDraftReader = {
  sourceId: GITHUB_ADVISORIES_SOURCE_ID,
  origin: "github",
  read({ payload }) {
    const ghsa = githubSchema.parse(payload);
    if (ghsa.withdrawn_at) return null;
    const scores: CvssScore[] = [];
    const v4 = ghsa.cvss_severities?.cvss_v4;
    const v3 = ghsa.cvss_severities?.cvss_v3;
    // GitHub writes { vector_string: null, score: 0 } for "no score".
    if (v4?.vector_string && v4.score !== null) {
      scores.push({ version: "4.0", score: v4.score, vector: v4.vector_string });
    }
    if (v3?.vector_string && v3.score !== null) {
      scores.push({
        version: v3.vector_string.startsWith("CVSS:3.0/") ? "3.0" : "3.1",
        score: v3.score,
        vector: v3.vector_string,
      });
    }
    const affected: AffectedProduct[] = (ghsa.vulnerabilities ?? []).flatMap(
      (v): AffectedProduct[] =>
        v.package
          ? [
              {
                identifier: {
                  kind: "package",
                  ecosystem:
                    (Object.hasOwn(GITHUB_TO_OSV_ECOSYSTEM, v.package.ecosystem)
                      ? GITHUB_TO_OSV_ECOSYSTEM[v.package.ecosystem]
                      : undefined) ?? v.package.ecosystem,
                  name: v.package.name,
                },
                versions: v.vulnerable_version_range ?? null,
              },
            ]
          : [],
    );
    const repo = githubRepo(ghsa.source_code_location);
    if (repo !== null) affected.push({ identifier: { kind: "github-repo", repo }, versions: null });
    return {
      aliases: [
        ...new Set([
          ghsa.ghsa_id,
          ...(ghsa.cve_id ? [ghsa.cve_id] : []),
          ...(ghsa.identifiers ?? []).map((i) => i.value),
        ]),
      ],
      title: ghsa.summary ?? null,
      description: ghsa.description ?? null,
      scores,
      publishedAt: parseSourceDate(ghsa.published_at),
      modifiedAt: parseSourceDate(ghsa.updated_at),
      exploitedAt: null,
      affected,
      // GitHub gives bare URLs, so every reference is Other (ADR-0033).
      references: (ghsa.references ?? []).map((url) => ({ url, type: "other" })),
      weaknesses: cweIdsIn((ghsa.cwes ?? []).map((c) => c.cwe_id)).map((cweId) => ({ cweId })),
    };
  },
};
