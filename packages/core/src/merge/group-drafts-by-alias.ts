import { type Alias, parseAlias } from "../domain/advisory.ts";
import type { SourcedAdvisoryDraft } from "./advisory-draft.ts";

/**
 * Groups Advisory drafts that share an Alias: each group becomes one Advisory
 * (ADR-0007). Grouping is transitive (A shares an ID with B, B with C) and does
 * not depend on the order of the drafts.
 *
 * If a group would hold two different CVE IDs, it is not merged. It is
 * reported as a merge conflict for the Admin, and split instead:
 *
 * - drafts naming exactly one CVE form one group per CVE;
 * - a draft naming no CVE joins the one CVE group it shares an Alias with
 *   (directly or through other drafts naming no CVE), or is held back if it
 *   touches several, or none;
 * - a draft naming two or more CVEs is held back;
 * - a non-CVE Alias found in two CVE groups belongs to neither: it is listed
 *   in the conflict instead of being given to one at random.
 *
 * Held-back drafts belong to no Advisory until the conflict goes away.
 */

export interface DraftGroup {
  /** Every Alias of the group, each once, CVE first, then GHSA, then the rest, sorted. */
  readonly aliases: readonly Alias[];
  /** In `sourceRecordId` order. */
  readonly drafts: readonly SourcedAdvisoryDraft[];
}

export interface MergeConflict {
  /** Stable key for storage: the CVE IDs, sorted, joined by spaces. */
  readonly key: string;
  readonly cveIds: readonly string[];
  /** Non-CVE Aliases that joined the CVEs; given to no Advisory. */
  readonly sharedAliases: readonly string[];
  /** Every Source Record involved, held back or not. */
  readonly sourceRecordIds: readonly number[];
  /** Records held back from every Advisory until the conflict is resolved. */
  readonly heldBackSourceRecordIds: readonly number[];
}

export interface GroupedDrafts {
  readonly groups: readonly DraftGroup[];
  readonly conflicts: readonly MergeConflict[];
}

const KIND_ORDER: Record<Alias["kind"], number> = { CVE: 0, GHSA: 1, PKSA: 2, OTHER: 3 };

export function compareAliases(a: Alias, b: Alias): number {
  return KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** The distinct, canonical Aliases of one draft. */
function aliasesOf(draft: SourcedAdvisoryDraft): Alias[] {
  const byId = new Map<string, Alias>();
  for (const raw of draft.draft.aliases) {
    const alias = parseAlias(raw);
    if (alias.id !== "") byId.set(alias.id, alias);
  }
  return [...byId.values()];
}

function makeGroup(
  drafts: readonly SourcedAdvisoryDraft[],
  aliasesByDraft: ReadonlyMap<SourcedAdvisoryDraft, readonly Alias[]>,
  excluded: ReadonlySet<string> = new Set(),
): DraftGroup {
  const byId = new Map<string, Alias>();
  for (const d of drafts) {
    for (const a of aliasesByDraft.get(d) ?? []) if (!excluded.has(a.id)) byId.set(a.id, a);
  }
  return {
    aliases: [...byId.values()].sort(compareAliases),
    drafts: [...drafts].sort((a, b) => a.sourceRecordId - b.sourceRecordId),
  };
}

/** Union-find over draft indexes. */
function connectedComponents(aliasLists: readonly (readonly Alias[])[]): number[][] {
  const parent = aliasLists.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] as number;
    // Path compression.
    let node = i;
    while (parent[node] !== root) {
      const next = parent[node] as number;
      parent[node] = root;
      node = next;
    }
    return root;
  };
  const firstDraftWithAlias = new Map<string, number>();
  aliasLists.forEach((aliases, i) => {
    for (const alias of aliases) {
      const first = firstDraftWithAlias.get(alias.id);
      if (first === undefined) firstDraftWithAlias.set(alias.id, i);
      else {
        const a = find(first);
        const b = find(i);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  });
  const components = new Map<number, number[]>();
  aliasLists.forEach((_, i) => {
    const root = find(i);
    const list = components.get(root);
    if (list === undefined) components.set(root, [i]);
    else list.push(i);
  });
  return [...components.values()];
}

export function groupDraftsByAlias(input: readonly SourcedAdvisoryDraft[]): GroupedDrafts {
  const drafts = [...input].sort((a, b) => a.sourceRecordId - b.sourceRecordId);
  const aliasLists = drafts.map(aliasesOf);
  const aliasesByDraft = new Map(drafts.map((d, i) => [d, aliasLists[i] ?? []]));
  const groups: DraftGroup[] = [];
  const conflicts: MergeConflict[] = [];

  for (const component of connectedComponents(aliasLists)) {
    const members = component.map((i) => drafts[i] as SourcedAdvisoryDraft);
    // A draft with no Alias at all forms a component of its own and is dropped:
    // the draft check requires one, so this only guards direct callers.
    if (members.every((d) => (aliasesByDraft.get(d) ?? []).length === 0)) continue;
    const cvesOf = (d: SourcedAdvisoryDraft) =>
      (aliasesByDraft.get(d) ?? []).filter((a) => a.kind === "CVE").map((a) => a.id);
    const cveIds = [...new Set(members.flatMap(cvesOf))].sort();
    if (cveIds.length <= 1) {
      groups.push(makeGroup(members, aliasesByDraft));
      continue;
    }
    const split = splitConflictingComponent(members, cvesOf, aliasesByDraft);
    groups.push(...split.groups);
    conflicts.push({
      key: cveIds.join(" "),
      cveIds,
      sharedAliases: split.sharedAliases,
      sourceRecordIds: members.map((d) => d.sourceRecordId).sort((a, b) => a - b),
      heldBackSourceRecordIds: split.heldBack.map((d) => d.sourceRecordId).sort((a, b) => a - b),
    });
  }

  groups.sort((a, b) => compareAliases(a.aliases[0] as Alias, b.aliases[0] as Alias));
  conflicts.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { groups, conflicts };
}

function splitConflictingComponent(
  members: readonly SourcedAdvisoryDraft[],
  cvesOf: (d: SourcedAdvisoryDraft) => string[],
  aliasesByDraft: ReadonlyMap<SourcedAdvisoryDraft, readonly Alias[]>,
): { groups: DraftGroup[]; sharedAliases: string[]; heldBack: SourcedAdvisoryDraft[] } {
  const byCve = new Map<string, SourcedAdvisoryDraft[]>();
  const heldBack: SourcedAdvisoryDraft[] = [];
  const withoutCve: SourcedAdvisoryDraft[] = [];
  for (const d of members) {
    const cves = cvesOf(d);
    if (cves.length === 1) {
      const cve = cves[0] as string;
      byCve.set(cve, [...(byCve.get(cve) ?? []), d]);
    } else if (cves.length === 0) withoutCve.push(d);
    else heldBack.push(d);
  }

  // Which CVE groups each Alias appears in, from the single-CVE drafts.
  const groupsWithAlias = (cveGroups: ReadonlyMap<string, readonly SourcedAdvisoryDraft[]>) => {
    const out = new Map<string, Set<string>>();
    for (const [cve, list] of cveGroups) {
      for (const d of list) {
        for (const a of aliasesByDraft.get(d) ?? []) {
          out.set(a.id, (out.get(a.id) ?? new Set()).add(cve));
        }
      }
    }
    return out;
  };

  // A draft without a CVE joins the single CVE group it touches, directly or
  // through other such drafts: repeat until nothing more joins. Touching two
  // groups holds it back for good, since groups only grow.
  let waiting = withoutCve;
  for (;;) {
    const owners = groupsWithAlias(byCve);
    const stillWaiting: SourcedAdvisoryDraft[] = [];
    let joined = false;
    for (const d of waiting) {
      const touched = new Set(
        (aliasesByDraft.get(d) ?? []).flatMap((a) => [...(owners.get(a.id) ?? [])]),
      );
      if (touched.size === 1) {
        const cve = [...touched][0] as string;
        byCve.set(cve, [...(byCve.get(cve) ?? []), d]);
        joined = true;
      } else if (touched.size > 1) heldBack.push(d);
      else stillWaiting.push(d);
    }
    waiting = stillWaiting;
    if (!joined) break;
  }
  heldBack.push(...waiting);

  const after = groupsWithAlias(byCve);
  const shared = new Set<string>();
  for (const [alias, cves] of after) if (cves.size > 1) shared.add(alias);

  const groups = [...byCve.values()].map((list) => makeGroup(list, aliasesByDraft, shared));
  return { groups, sharedAliases: [...shared].sort(), heldBack };
}
