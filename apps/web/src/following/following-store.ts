import { useSyncExternalStore } from "react";
import { z } from "zod";

/**
 * The Products a Visitor Follows, kept only in their browser (ADR-0015). It can be
 * exported to a file and imported back, so it can later move into an account.
 */
const STORAGE_KEY = "sti.following";
/** The most Products one browser can Follow; reading and writing both keep to it. */
const MAX_FOLLOWED = 5000;

const productSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(200);
const followingFile = z.object({
  version: z.literal(1),
  productSlugs: z.array(productSlug).max(MAX_FOLLOWED),
});
export type FollowingFile = z.infer<typeof followingFile>;

const listeners = new Set<() => void>();
let cached: { raw: string | null; slugs: readonly string[] } = { raw: null, slugs: [] };

/** The stored text, or null when there is none or the browser blocks site storage. */
function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function readSlugs(): readonly string[] {
  const raw = readStored();
  if (raw === cached.raw) return cached.slugs;
  let slugs: readonly string[] = [];
  try {
    const parsed = followingFile.safeParse(JSON.parse(raw ?? "null"));
    if (parsed.success) slugs = parsed.data.productSlugs;
  } catch {
    // Unreadable storage counts as an empty list.
  }
  cached = { raw, slugs };
  return slugs;
}

/** Saves the list; throws a readable message, and keeps the old list, when it cannot. */
function writeSlugs(slugs: readonly string[]) {
  const unique = [...new Set(slugs)].sort();
  if (unique.length > MAX_FOLLOWED) {
    throw new Error(`You can follow at most ${MAX_FOLLOWED} Products.`);
  }
  const file: FollowingFile = { version: 1, productSlugs: unique };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(file));
  } catch {
    throw new Error("This browser does not let the site save your Following list.");
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keeps tabs in step when another tab changes the list.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The followed Product slugs, re-rendering when they change. */
export function useFollowedProductSlugs(): readonly string[] {
  return useSyncExternalStore(subscribe, readSlugs, () => []);
}

export function followProduct(slug: string) {
  writeSlugs([...readSlugs(), slug]);
}

export function unfollowProduct(slug: string) {
  writeSlugs(readSlugs().filter((s) => s !== slug));
}

/** The list as the text of a downloadable file. */
export function exportFollowing(): string {
  return JSON.stringify(
    { version: 1, productSlugs: [...readSlugs()] } satisfies FollowingFile,
    null,
    2,
  );
}

/** Adds the Products in an exported file; throws a readable message when the file is not one. */
export function importFollowing(text: string) {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("That file is not a Following export.");
  }
  const parsed = followingFile.safeParse(json);
  if (!parsed.success) throw new Error("That file is not a Following export.");
  writeSlugs([...readSlugs(), ...parsed.data.productSlugs]);
}
