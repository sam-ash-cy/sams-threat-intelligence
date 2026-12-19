import type {
  AdvisoryDraft,
  AdvisoryDraftReader,
  AffectedProduct,
  CvssScore,
  CvssVersion,
  JsonValue,
  StoredSourceRecord,
} from "@sti/core";
import { z } from "zod";

/**
 * Test-only Advisory draft readers for the trimmed records in `records/`
 * (ADR-0026). The records are shaped like real CVE List (CVE JSON 5), NVD API
 * 2.0, GitHub Advisory Database (REST), OSV and CISA KEV data, so the rebuild
 * can be tested end to end before the real adapters exist. They are not the
 * real adapters' readers: those live beside each adapter in
 * `packages/core/src/sources/adapters/` and are registered in
 * `@sti/sync`'s `registeredAdvisoryDraftReaders`. They do show the mapping
 * each one needs.
 */

const FIXTURE_DIR = `${import.meta.dir}/records`;

/** Reads one fixture record from `records/`. */
export async function readAdvisoryFixture(name: string): Promise<unknown> {
  return Bun.file(`${FIXTURE_DIR}/${name}`).json();
}

const date = (value: string | null | undefined): Date | null => {
  if (value === null || value === undefined) return null;
  // NVD writes times without a zone; they are UTC.
  const iso = /[zZ]|[+-]\d\d:\d\d$/.test(value) || value.length === 10 ? value : `${value}Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const english = (list: readonly { lang: string; value: string }[] | undefined) =>
  list?.find((d) => d.lang.startsWith("en"))?.value ?? null;

const baseDraft: AdvisoryDraft = {
  aliases: [],
  title: null,
  description: null,
  scores: [],
  publishedAt: null,
  modifiedAt: null,
  exploitedAt: null,
  affected: [],
  references: [],
};

// ---------------------------------------------------------------- CVE List (CVE JSON 5)

const cveRecordSchema = z.looseObject({
  cveMetadata: z.looseObject({
    cveId: z.string(),
    state: z.string(),
    datePublished: z.string().optional(),
    dateUpdated: z.string().optional(),
  }),
  containers: z.looseObject({
    cna: z.looseObject({
      title: z.string().optional(),
      affected: z
        .array(z.looseObject({ vendor: z.string(), product: z.string(), versions: z.unknown() }))
        .optional(),
      descriptions: z.array(z.looseObject({ lang: z.string(), value: z.string() })).optional(),
      metrics: z.array(z.record(z.string(), z.unknown())).optional(),
      references: z.array(z.looseObject({ url: z.string() })).optional(),
    }),
  }),
});

const cvssEntry = z.looseObject({
  version: z.string(),
  baseScore: z.number(),
  vectorString: z.string().optional(),
});

function cveRecordScores(metrics: readonly Record<string, unknown>[]): CvssScore[] {
  const out: CvssScore[] = [];
  for (const metric of metrics) {
    for (const [key, version] of [
      ["cvssV4_0", "4.0"],
      ["cvssV3_1", "3.1"],
      ["cvssV3_0", "3.0"],
      ["cvssV2_0", "2.0"],
    ] as const) {
      const parsed = cvssEntry.safeParse(metric[key]);
      if (parsed.success) {
        out.push({
          version,
          score: parsed.data.baseScore,
          vector: parsed.data.vectorString ?? null,
        });
      }
    }
  }
  return out;
}

export const fixtureCveListReader: AdvisoryDraftReader = {
  sourceId: "cve-list",
  origin: "cve-record",
  read({ payload }: StoredSourceRecord) {
    const record = cveRecordSchema.parse(payload);
    if (record.cveMetadata.state !== "PUBLISHED") return null;
    const cna = record.containers.cna;
    return {
      ...baseDraft,
      aliases: [record.cveMetadata.cveId],
      title: cna.title ?? null,
      description: english(cna.descriptions),
      scores: cveRecordScores(cna.metrics ?? []),
      publishedAt: date(record.cveMetadata.datePublished),
      modifiedAt: date(record.cveMetadata.dateUpdated),
      affected: (cna.affected ?? []).map(
        (a): AffectedProduct => ({
          identifier: { kind: "cve-name", vendor: a.vendor, product: a.product },
          versions: (a.versions ?? null) as JsonValue | null,
        }),
      ),
      references: (cna.references ?? []).map((r) => r.url),
    };
  },
};

// ---------------------------------------------------------------- NVD API 2.0

const nvdMetric = z.looseObject({
  source: z.string(),
  type: z.enum(["Primary", "Secondary"]),
  cvssData: z.looseObject({ version: z.string(), baseScore: z.number(), vectorString: z.string() }),
});

const nvdSchema = z.looseObject({
  cve: z.looseObject({
    id: z.string(),
    sourceIdentifier: z.string().optional(),
    published: z.string(),
    lastModified: z.string(),
    vulnStatus: z.string(),
    descriptions: z.array(z.looseObject({ lang: z.string(), value: z.string() })),
    metrics: z.record(z.string(), z.array(nvdMetric)).optional(),
    configurations: z
      .array(
        z.looseObject({
          nodes: z.array(
            z.looseObject({
              cpeMatch: z.array(z.looseObject({ vulnerable: z.boolean(), criteria: z.string() })),
            }),
          ),
        }),
      )
      .optional(),
    references: z.array(z.looseObject({ url: z.string() })).optional(),
  }),
});

const NVD_METRIC_VERSIONS: Record<string, CvssVersion> = {
  cvssMetricV40: "4.0",
  cvssMetricV31: "3.1",
  cvssMetricV30: "3.0",
  cvssMetricV2: "2.0",
};

export const fixtureNvdReader: AdvisoryDraftReader = {
  sourceId: "nvd",
  origin: "nvd",
  read({ payload }: StoredSourceRecord) {
    const { cve } = nvdSchema.parse(payload);
    if (cve.vulnStatus === "Rejected") return null;
    const scores: CvssScore[] = [];
    for (const [key, list] of Object.entries(cve.metrics ?? {})) {
      const version = NVD_METRIC_VERSIONS[key];
      if (version === undefined) continue;
      for (const m of list) {
        scores.push({
          version,
          score: m.cvssData.baseScore,
          vector: m.cvssData.vectorString,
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
        for (const match of node.cpeMatch) {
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
      ...baseDraft,
      aliases: [cve.id],
      description: english(cve.descriptions),
      scores,
      publishedAt: date(cve.published),
      modifiedAt: date(cve.lastModified),
      affected,
      references: (cve.references ?? []).map((r) => r.url),
    };
  },
};

// ---------------------------------------------------------------- GitHub Advisory Database (REST)

const GITHUB_ECOSYSTEMS: Record<string, string> = {
  composer: "Packagist",
  npm: "npm",
  pip: "PyPI",
  rubygems: "RubyGems",
  maven: "Maven",
  nuget: "NuGet",
  go: "Go",
  rust: "crates.io",
};

const githubScore = z
  .looseObject({ vector_string: z.string().nullable(), score: z.number() })
  .optional();

const githubSchema = z.looseObject({
  ghsa_id: z.string(),
  cve_id: z.string().nullable(),
  summary: z.string(),
  description: z.string().nullable(),
  identifiers: z.array(z.looseObject({ type: z.string(), value: z.string() })),
  references: z.array(z.string()),
  published_at: z.string(),
  updated_at: z.string(),
  withdrawn_at: z.string().nullable(),
  vulnerabilities: z.array(
    z.looseObject({
      package: z.looseObject({ ecosystem: z.string(), name: z.string() }).nullable(),
      vulnerable_version_range: z.string().nullable(),
    }),
  ),
  cvss_severities: z.looseObject({ cvss_v3: githubScore, cvss_v4: githubScore }).optional(),
});

export const fixtureGithubAdvisoriesReader: AdvisoryDraftReader = {
  sourceId: "github-advisories",
  origin: "github",
  read({ payload }: StoredSourceRecord) {
    const ghsa = githubSchema.parse(payload);
    if (ghsa.withdrawn_at !== null) return null;
    const scores: CvssScore[] = [];
    const v4 = ghsa.cvss_severities?.cvss_v4;
    const v3 = ghsa.cvss_severities?.cvss_v3;
    // GitHub writes { vector_string: null, score: 0 } for "no score".
    if (v4 !== undefined && v4.vector_string !== null) {
      scores.push({ version: "4.0", score: v4.score, vector: v4.vector_string });
    }
    if (v3 !== undefined && (v3.vector_string !== null || v3.score > 0)) {
      scores.push({ version: "3.1", score: v3.score, vector: v3.vector_string });
    }
    return {
      ...baseDraft,
      aliases: [
        ghsa.ghsa_id,
        ...(ghsa.cve_id === null ? [] : [ghsa.cve_id]),
        ...ghsa.identifiers.map((i) => i.value),
      ],
      title: ghsa.summary,
      description: ghsa.description,
      scores,
      publishedAt: date(ghsa.published_at),
      modifiedAt: date(ghsa.updated_at),
      affected: ghsa.vulnerabilities.flatMap((v): AffectedProduct[] =>
        v.package === null
          ? []
          : [
              {
                identifier: {
                  kind: "package",
                  ecosystem: GITHUB_ECOSYSTEMS[v.package.ecosystem] ?? v.package.ecosystem,
                  name: v.package.name,
                },
                versions: v.vulnerable_version_range,
              },
            ],
      ),
      references: ghsa.references,
    };
  },
};

// ---------------------------------------------------------------- OSV

const osvSchema = z.looseObject({
  id: z.string(),
  modified: z.string(),
  published: z.string().optional(),
  withdrawn: z.string().optional(),
  aliases: z.array(z.string()).optional(),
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
    .optional(),
  references: z.array(z.looseObject({ url: z.string() })).optional(),
});

export const fixtureOsvReader: AdvisoryDraftReader = {
  sourceId: "osv",
  origin: "osv",
  read({ payload }: StoredSourceRecord) {
    const osv = osvSchema.parse(payload);
    if (osv.withdrawn !== undefined) return null;
    return {
      ...baseDraft,
      // `aliases` only: `related` names different vulnerabilities (ADR-0007).
      aliases: [osv.id, ...(osv.aliases ?? [])],
      title: osv.summary ?? null,
      description: osv.details ?? null,
      // OSV gives CVSS vectors, not scores; this fixture reader leaves them out.
      scores: [],
      publishedAt: date(osv.published),
      modifiedAt: date(osv.modified),
      affected: (osv.affected ?? []).flatMap((a): AffectedProduct[] =>
        a.package === undefined
          ? []
          : [
              {
                identifier: {
                  kind: "package",
                  ecosystem: a.package.ecosystem,
                  name: a.package.name,
                },
                versions: { ranges: a.ranges ?? null, versions: a.versions ?? null } as JsonValue,
              },
            ],
      ),
      references: (osv.references ?? []).map((r) => r.url),
    };
  },
};

// ---------------------------------------------------------------- CISA KEV

const kevSchema = z.looseObject({
  cveID: z.string(),
  vulnerabilityName: z.string(),
  dateAdded: z.string(),
  shortDescription: z.string(),
});

export const fixtureCisaKevReader: AdvisoryDraftReader = {
  sourceId: "cisa-kev",
  origin: "kev",
  read({ payload }: StoredSourceRecord) {
    const kev = kevSchema.parse(payload);
    return {
      ...baseDraft,
      aliases: [kev.cveID],
      // KEV's name and text are last-resort fallbacks; the merge prefers every other Source.
      title: kev.vulnerabilityName,
      description: kev.shortDescription,
      exploitedAt: date(kev.dateAdded),
    };
  },
};

export const fixtureAdvisoryDraftReaders: readonly AdvisoryDraftReader[] = [
  fixtureCveListReader,
  fixtureNvdReader,
  fixtureGithubAdvisoriesReader,
  fixtureOsvReader,
  fixtureCisaKevReader,
];
