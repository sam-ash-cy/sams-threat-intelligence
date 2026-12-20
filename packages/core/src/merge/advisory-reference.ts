/**
 * Typed reference links (ADR-0032). Each reference is an Advisory, Patch,
 * Exploit or Other link, read from the type its Source gives.
 */

/** In precedence order: when Sources (or one Source's tags) disagree, the earliest wins. */
export const REFERENCE_TYPES = ["exploit", "patch", "advisory", "other"] as const;
export type ReferenceType = (typeof REFERENCE_TYPES)[number];

export interface AdvisoryReference {
  readonly url: string;
  readonly type: ReferenceType;
}

/**
 * CVE JSON 5 tags, NVD tags ("Vendor Advisory") and OSV types ("FIX") seen
 * after lower-casing and turning spaces into hyphens. Anything else is Other.
 */
const TYPE_BY_TAG: ReadonlyMap<string, ReferenceType> = new Map<string, ReferenceType>([
  ["exploit", "exploit"],
  ["evidence", "exploit"],
  ["patch", "patch"],
  ["fix", "patch"],
  ["advisory", "advisory"],
  ["vendor-advisory", "advisory"],
  ["third-party-advisory", "advisory"],
]);

/** The type a Source's tags give a reference: the highest-precedence one, or Other. */
export function referenceTypeFromTags(tags: readonly string[]): ReferenceType {
  return strongest(
    tags.map((t) => TYPE_BY_TAG.get(t.trim().toLowerCase().replaceAll(" ", "-")) ?? "other"),
  );
}

/** Each URL once, in first-seen order, with the highest-precedence type any list gave it. */
export function mergeReferences(
  ...lists: readonly (readonly AdvisoryReference[])[]
): AdvisoryReference[] {
  const byUrl = new Map<string, ReferenceType>();
  for (const { url, type } of lists.flat()) {
    byUrl.set(url, strongest([byUrl.get(url) ?? "other", type]));
  }
  return [...byUrl].map(([url, type]) => ({ url, type }));
}

function strongest(types: readonly ReferenceType[]): ReferenceType {
  return REFERENCE_TYPES.find((t) => types.includes(t)) ?? "other";
}
