import { z } from "zod";
import type { SourceResponse } from "../../conditional-fetch.ts";
import type { Source, SyncCursor } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { readTextLines, TextLineError } from "../osv/read-text-lines.ts";
import { CVE_ID_PATTERN } from "../read-source-fields.ts";

/**
 * EPSS (ADR-0044): FIRST's daily estimate of how likely each CVE is to be
 * exploited, one gzip CSV for every CVE, never one request per CVE.
 *
 *   GET https://epss.empiricalsecurity.com/epss_scores-current.csv.gz
 *
 * The URL redirects to the day's file, on the same host. An unchanged file
 * costs a 304. Its rows are not Source Records: the runner stores them in
 * `epss_scores`, only the latest score per CVE (`stores`). No key.
 *
 * A row that does not parse is left out and recorded as skipped. A file with
 * no header, no rows or too many bad rows fails the Sync.
 */

export const EPSS_SOURCE_ID = "epss";
export const EPSS_HOST = "epss.empiricalsecurity.com";
export const EPSS_URL = `https://${EPSS_HOST}/epss_scores-current.csv.gz`;

/** About 13 MiB in 2026; a gzip bomb stops here (ADR-0022). */
const MAX_CSV_BYTES = 100 * 1024 * 1024;
const MAX_LINE_CHARACTERS = 200;
/** More bad rows than this means the format changed, not that a row is broken. */
export const MAX_EPSS_BAD_ROWS = 1000;

/** `0.04753`, `1` or `4e-05`; never an empty string, which `Number` reads as 0. */
const probability = z
  .string()
  .regex(/^\d+(\.\d+)?([eE]-\d+)?$/)
  .transform(Number)
  .pipe(z.number().min(0).max(1));

const rowSchema = z.tuple([z.string().max(30).regex(CVE_ID_PATTERN), probability, probability]);

const headerSchema = z.object({
  modelVersion: z.string().regex(/^[\w.-]{1,64}$/),
  scoreDate: z.iso.date(),
});

/** One CVE's score, as the draft carries it to `epss_scores`. */
export const epssScoreSchema = z.object({
  cveId: z.string().regex(CVE_ID_PATTERN),
  score: z.number().min(0).max(1),
  percentile: z.number().min(0).max(1),
  /** The day the file scores, `YYYY-MM-DD`. */
  scoreDate: z.iso.date(),
  modelVersion: z.string(),
});
export type EpssScore = z.output<typeof epssScoreSchema>;

export const epssSource: Source = {
  id: EPSS_SOURCE_ID,
  route: "aggregator",
  key: "none",
  // One request a Sync, plus its redirect; this only guards against a runaway.
  rateLimit: { requests: 1, perSeconds: 10 },
  allowedHosts: [EPSS_HOST],
  timeoutMs: 2 * 60_000,
  // The file changes once a day, so most checks cost a 304.
  syncIntervalMinutes: 6 * 60,
  stores: "epss-scores",
  attribution: {
    name: "FIRST EPSS",
    homepage: "https://www.first.org/epss/",
    termsUrl: "https://www.first.org/epss/faq",
    notice: "EPSS scores from FIRST.org (https://www.first.org/epss/).",
  },
  terms: {
    credit: "Exploit Prediction Scoring System (EPSS) scores from FIRST.org.",
    store: "full",
    display: "link-only",
    redistribute: "unknown",
    commercial: "unknown",
    logos: "not-allowed",
    reviewedAt: "2026-12-23",
    review: "needs-review",
    caveats:
      "FIRST publishes the scores free of charge and asks for attribution. It states no licence, so redistribution and commercial use are not confirmed.",
  },
  async *sync({ request, recordSkip }) {
    const response = await request.fetch(EPSS_URL, { conditional: true });
    if (response.notModified) return undefined;
    const invalid = () =>
      new SourceFetchError(
        "invalid-response",
        `Response from ${describeUrlForErrors(response.url)} is not the EPSS daily file`,
      );

    let header: z.output<typeof headerSchema> | undefined;
    let lineNumber = 0;
    let stored = 0;
    let bad = 0;
    try {
      for await (const line of readTextLines(gunzip(response), MAX_LINE_CHARACTERS)) {
        lineNumber += 1;
        if (lineNumber === 1) {
          const match = /^#model_version:([^,]+),score_date:(\d{4}-\d{2}-\d{2})T/.exec(line);
          header = headerSchema.parse({ modelVersion: match?.[1], scoreDate: match?.[2] });
          continue;
        }
        if (lineNumber === 2) {
          if (line !== "cve,epss,percentile") throw invalid();
          continue;
        }
        if (header === undefined) throw invalid();
        const fields = line.split(",");
        const row = rowSchema.safeParse(fields);
        if (!row.success) {
          bad += 1;
          if (bad > MAX_EPSS_BAD_ROWS) throw invalid();
          const cveId = fields[0] ?? "";
          recordSkip?.({
            kind: "skipped-record",
            key: cveId.length <= 30 && CVE_ID_PATTERN.test(cveId) ? cveId : `line-${lineNumber}`,
            reason: "bad-row",
          });
          continue;
        }
        const [cveId, score, percentile] = row.data;
        stored += 1;
        const payload: EpssScore = { cveId, score, percentile, ...header };
        yield { sourceId: EPSS_SOURCE_ID, externalId: cveId, payload, modifiedAt: null };
      }
    } catch (error) {
      if (error instanceof z.ZodError || error instanceof TextLineError) throw invalid();
      throw error;
    }
    if (header === undefined || stored === 0) throw invalid();
    const next: SyncCursor = { ...header };
    return next;
  },
};

/** The decompressed bytes, stopping at `MAX_CSV_BYTES`; a cut-short or broken file throws. */
async function* gunzip(response: SourceResponse): AsyncGenerator<Uint8Array, void, void> {
  const compressed = response.bytes?.() as Uint8Array<ArrayBuffer>;
  const reader = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      total += value.byteLength;
      if (total > MAX_CSV_BYTES) throw new TextLineError("The file is over the limit");
      yield value;
    }
  } catch (error) {
    if (error instanceof TextLineError) throw error;
    throw new TextLineError("The file does not decompress");
  } finally {
    await reader.cancel().catch(() => {});
  }
}
