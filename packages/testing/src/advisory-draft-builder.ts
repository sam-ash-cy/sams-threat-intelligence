import type {
  AdvisoryDraft,
  AdvisoryOrigin,
  AdvisoryReference,
  AffectedProduct,
  CvssScore,
  CvssVersion,
  DraftWeakness,
  Identifier,
  JsonValue,
  SourcedAdvisoryDraft,
  SsvcDecision,
} from "@sti/core";

/**
 * Builds Advisory drafts for merge and matching tests (ADR-0021, ADR-0026).
 * Starts from a valid draft with one Alias and nothing else, so a test only
 * states what it is about:
 *
 *   aDraft("nvd").withAliases("CVE-2024-4577").scored("3.1", 9.8).build()
 */

let recordSequence = 0;

const ORIGIN_SOURCE_IDS: Record<AdvisoryOrigin, string> = {
  "cve-record": "cve-list",
  nvd: "nvd",
  github: "github-advisories",
  wordfence: "wordfence",
  osv: "osv",
  kev: "cisa-kev",
  other: "other",
};

export class AdvisoryDraftBuilder {
  #origin: AdvisoryOrigin;
  #sourceId: string;
  #recordId: number;
  #fetchedAt = new Date("2026-12-01T00:00:00Z");
  #draft: {
    -readonly [K in keyof AdvisoryDraft]: AdvisoryDraft[K];
  };

  constructor(origin: AdvisoryOrigin) {
    recordSequence += 1;
    this.#origin = origin;
    this.#sourceId = ORIGIN_SOURCE_IDS[origin];
    this.#recordId = recordSequence;
    this.#draft = {
      aliases: [`OTHER-${recordSequence}`],
      title: null,
      description: null,
      scores: [],
      publishedAt: null,
      modifiedAt: null,
      exploitedAt: null,
      affected: [],
      references: [],
    };
  }

  fromSource(sourceId: string): this {
    this.#sourceId = sourceId;
    return this;
  }

  /** The `source_records.id` it pretends to come from; drafts are merged in this order. */
  withRecordId(id: number): this {
    this.#recordId = id;
    return this;
  }

  fetchedAt(date: string): this {
    this.#fetchedAt = new Date(date);
    return this;
  }

  withAliases(...aliases: string[]): this {
    this.#draft.aliases = aliases;
    return this;
  }

  titled(title: string | null): this {
    this.#draft.title = title;
    return this;
  }

  described(description: string | null): this {
    this.#draft.description = description;
    return this;
  }

  scored(version: CvssVersion, score: number, extra: Partial<CvssScore> = {}): this {
    this.#draft.scores = [...this.#draft.scores, { version, score, vector: null, ...extra }];
    return this;
  }

  published(date: string): this {
    this.#draft.publishedAt = new Date(date);
    return this;
  }

  modified(date: string): this {
    this.#draft.modifiedAt = new Date(date);
    return this;
  }

  exploited(date: string): this {
    this.#draft.exploitedAt = new Date(date);
    return this;
  }

  /** Any Identifier but a keyword; a keyword is kept, so tests can check that it is refused. */
  affecting(identifier: Identifier, versions: JsonValue | null = null): this {
    const affected = { identifier, versions } as AffectedProduct;
    this.#draft.affected = [...this.#draft.affected, affected];
    return this;
  }

  /** A bare URL is an Other reference. */
  withReferences(...references: (string | AdvisoryReference)[]): this {
    const typed = references.map((r) =>
      typeof r === "string" ? { url: r, type: "other" as const } : r,
    );
    this.#draft.references = [...this.#draft.references, ...typed];
    return this;
  }

  /** A bare CWE ID is the Source's own; pass `{ cweId, fromCisaAdp: true }` for Vulnrichment's. */
  withWeaknesses(...weaknesses: (string | DraftWeakness)[]): this {
    const typed = weaknesses.map((w) => (typeof w === "string" ? { cweId: w } : w));
    this.#draft.weaknesses = [...(this.#draft.weaknesses ?? []), ...typed];
    return this;
  }

  withSsvc(ssvc: Partial<SsvcDecision>): this {
    this.#draft.ssvc = {
      exploitation: null,
      automatable: null,
      technicalImpact: null,
      assessedAt: null,
      ...ssvc,
    };
    return this;
  }

  /** KEV's `knownRansomwareCampaignUse`: true "Known", false "Unknown". */
  ransomwareUse(known: boolean | null): this {
    this.#draft.knownRansomwareUse = known;
    return this;
  }

  build(): SourcedAdvisoryDraft {
    return {
      sourceRecordId: this.#recordId,
      sourceId: this.#sourceId,
      origin: this.#origin,
      fetchedAt: this.#fetchedAt,
      draft: { ...this.#draft },
    };
  }

  /** Only the draft, as a reader returns it. */
  buildDraft(): AdvisoryDraft {
    return { ...this.#draft };
  }
}

export const aDraft = (origin: AdvisoryOrigin = "other"): AdvisoryDraftBuilder =>
  new AdvisoryDraftBuilder(origin);
