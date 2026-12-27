import { z } from "zod";
import { CVE_LIST_SOURCE_ID } from "../sources/adapters/cve-list/cve-list-source.ts";
import { NVD_SOURCE_ID } from "../sources/adapters/nvd/nvd-source.ts";
import { OSV_SOURCE_ID } from "../sources/adapters/osv/osv-source.ts";
import { WORDFENCE_SOURCE_ID } from "../sources/adapters/wordfence/wordfence-source.ts";

/**
 * What one Source says about one affected Identifier's versions, in short
 * words: the affected ranges and the versions it says fix them.
 * Read from the versions stored exactly as published; nothing is evaluated
 * against a version, and nothing is called a fix unless the
 * Source says so: OSV `fixed` events, CVE `lessThan`, `changes` to
 * unaffected and ranges marked unaffected from a version onwards, Wordfence's
 * patched versions. NVD's end of range and GitHub's range text say what is
 * affected, never what fixes it.
 */
export interface StatedVersions {
  readonly affected: string[];
  readonly fixed: string[];
}

/** The most of either list kept for one Identifier: the Advisory page has them all. */
export const STATED_VERSIONS_LIMIT = 10;

/** A version string as a Source states it: untrusted text, escaped on output. */
const version = z.string().trim().min(1).max(100);

const osvVersionsSchema = z.looseObject({
  ranges: z
    .array(
      z.looseObject({
        type: z.string(),
        events: z.array(
          z.looseObject({
            introduced: z.unknown().optional(),
            fixed: z.unknown().optional(),
            last_affected: z.unknown().optional(),
            limit: z.unknown().optional(),
          }),
        ),
      }),
    )
    .nullish(),
  versions: z.array(z.unknown()).nullish(),
});

const cveVersionsSchema = z.array(
  z.looseObject({
    version: z.string().optional(),
    status: z.string().optional(),
    versionType: z.string().optional(),
    lessThan: z.string().optional(),
    lessThanOrEqual: z.string().optional(),
    changes: z
      .array(z.looseObject({ at: z.unknown().optional(), status: z.unknown().optional() }))
      .optional(),
  }),
);

const nvdVersionsSchema = z.looseObject({
  versionStartIncluding: version.optional(),
  versionStartExcluding: version.optional(),
  versionEndIncluding: version.optional(),
  versionEndExcluding: version.optional(),
});

const wordfenceVersionsSchema = z.looseObject({
  affected: z.record(z.string(), z.unknown()).nullish(),
  patched: z.array(z.unknown()).nullish(),
});

const isVersion = (v: unknown): v is string => version.safeParse(v).success;
/** "0" and "*" mean "from the first version" in OSV and CVE records. */
const fromStart = (v: string | undefined) => v === undefined || v === "0" || v === "*" || v === "";

/** Whether one record's version `a` comes before its version `b`, by their numbers alone. */
function isBelow(a: string | undefined, b: string): boolean {
  if (fromStart(a)) return true;
  const numbers = (v: string) => (v.match(/\d+/g) ?? []).map(Number);
  const [left, right] = [numbers(a ?? ""), numbers(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return false;
}

function osvVersions(stated: unknown): StatedVersions {
  const parsed = osvVersionsSchema.safeParse(stated);
  if (!parsed.success) return { affected: [], fixed: [] };
  const affected: string[] = [];
  const fixed: string[] = [];
  for (const range of parsed.data.ranges ?? []) {
    // GIT ranges name commits, not versions.
    if (range.type === "GIT") continue;
    let open: string | undefined;
    let isOpen = false;
    const close = (op: string, to: string) => {
      affected.push(isOpen && !fromStart(open) ? `>= ${open}, ${op} ${to}` : `${op} ${to}`);
      isOpen = false;
    };
    for (const event of range.events) {
      if (isVersion(event.introduced)) {
        open = event.introduced;
        isOpen = true;
      } else if (isVersion(event.fixed)) {
        close("<", event.fixed);
        fixed.push(event.fixed);
      } else if (isVersion(event.last_affected)) close("<=", event.last_affected);
      else if (isVersion(event.limit)) close("<", event.limit);
    }
    if (isOpen) affected.push(fromStart(open) ? "every version" : `>= ${open}`);
  }
  // Some records list versions instead of ranges.
  if (affected.length === 0) affected.push(...(parsed.data.versions ?? []).filter(isVersion));
  return { affected, fixed };
}

function cveVersions(stated: unknown): StatedVersions {
  const parsed = cveVersionsSchema.safeParse(stated);
  if (!parsed.success) return { affected: [], fixed: [] };
  const affected: string[] = [];
  const fixed: string[] = [];
  // Where the affected versions start. None listed: the record affects all but the unaffected.
  const starts = parsed.data
    .filter((v) => v.status === "affected" && v.versionType !== "git")
    .map((v) => v.version);
  for (const v of parsed.data) {
    if (v.versionType === "git") continue;
    // `defaultStatus: affected` records (the Linux kernel CNA's, for one) list
    // each fixed branch as "unaffected from X" up to "6.6.*" or "*": X is where the fix
    // lands. A range that ends at a version is a fix too, unless every affected range
    // starts above it: then it was unaffected before the flaw came in.
    if (v.status === "unaffected") {
      const end = v.lessThan ?? v.lessThanOrEqual;
      if (end === undefined || fromStart(v.version) || !isVersion(v.version)) continue;
      const from = v.version;
      if (end.endsWith("*") || starts.length === 0 || starts.some((s) => isBelow(s, from)))
        fixed.push(from);
      continue;
    }
    if (v.status !== "affected") continue;
    const from = fromStart(v.version) ? undefined : v.version;
    const upTo = (op: string, to: string) =>
      to === "*"
        ? from
          ? `>= ${from}`
          : "every version"
        : `${from ? `>= ${from}, ` : ""}${op} ${to}`;
    if (isVersion(v.lessThan)) {
      affected.push(upTo("<", v.lessThan));
      if (!v.lessThan.includes("*")) fixed.push(v.lessThan);
    } else if (isVersion(v.lessThanOrEqual)) affected.push(upTo("<=", v.lessThanOrEqual));
    else if (isVersion(v.version)) affected.push(v.version);
    for (const change of v.changes ?? []) {
      if (change.status === "unaffected" && isVersion(change.at)) fixed.push(change.at);
    }
  }
  return { affected, fixed };
}

function nvdVersions(stated: unknown): StatedVersions {
  const parsed = nvdVersionsSchema.safeParse(stated);
  if (!parsed.success) return { affected: [], fixed: [] };
  const v = parsed.data;
  const parts = [
    v.versionStartIncluding && `>= ${v.versionStartIncluding}`,
    v.versionStartExcluding && `> ${v.versionStartExcluding}`,
    v.versionEndIncluding && `<= ${v.versionEndIncluding}`,
    v.versionEndExcluding && `< ${v.versionEndExcluding}`,
  ].filter((p) => typeof p === "string");
  // No range: the CPE itself names the version, and its label already shows it.
  return { affected: parts.length === 0 ? [] : [parts.join(", ")], fixed: [] };
}

function wordfenceVersions(stated: unknown): StatedVersions {
  const parsed = wordfenceVersionsSchema.safeParse(stated);
  if (!parsed.success) return { affected: [], fixed: [] };
  return {
    affected: Object.keys(parsed.data.affected ?? {}).filter(isVersion),
    fixed: (parsed.data.patched ?? []).filter(isVersion),
  };
}

const READERS: Record<string, (stated: unknown) => StatedVersions> = {
  [OSV_SOURCE_ID]: osvVersions,
  [CVE_LIST_SOURCE_ID]: cveVersions,
  [NVD_SOURCE_ID]: nvdVersions,
  [WORDFENCE_SOURCE_ID]: wordfenceVersions,
};

/**
 * One Source's stored versions for one affected Identifier, in words. A
 * Source not read here that stores text (GitHub's range, a CSAF or MSRC
 * product name) shows that text as affected; any other shape shows nothing.
 */
export function describeStatedVersions(
  sourceId: string,
  stated: unknown,
  limit = STATED_VERSIONS_LIMIT,
): StatedVersions {
  const read = READERS[sourceId];
  const { affected, fixed } = read
    ? read(stated)
    : { affected: isVersion(stated) ? [stated] : [], fixed: [] };
  return {
    affected: [...new Set(affected)].slice(0, limit),
    fixed: [...new Set(fixed)].slice(0, limit),
  };
}
