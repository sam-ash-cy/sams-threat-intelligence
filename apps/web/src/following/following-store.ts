import { useSyncExternalStore } from "react";
import { z } from "zod";

/**
 * The Products and Vendors a Visitor Follows, kept only in their browser
 * (ADR-0015, ADR-0060). It can be exported to a file and imported back, so it
 * can later move into an account. Following a Vendor means every Product it has.
 */
const STORAGE_KEY = "sti.following";
/** The most Products one browser can Follow; reading and writing both keep to it. */
const MAX_FOLLOWED = 5000;
/** The most Vendors one browser can Follow: what `GET /api/vendors?slug=` takes in one request. */
const MAX_FOLLOWED_VENDORS = 200;

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(200);
/** `vendors` was added with ADR-0060; an older export without it still imports. */
const followingFile = z.object({
  version: z.literal(1),
  productSlugs: z.array(slug).max(MAX_FOLLOWED),
  vendors: z.array(slug).max(MAX_FOLLOWED_VENDORS).default([]),
});
export type FollowingFile = z.output<typeof followingFile>;

export interface Followed {
  readonly products: readonly string[];
  readonly vendors: readonly string[];
}
const NOTHING: Followed = { products: [], vendors: [] };

const listeners = new Set<() => void>();
let cached: { raw: string | null; followed: Followed } = { raw: null, followed: NOTHING };

/** The stored text, or null when there is none or the browser blocks site storage. */
function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function readFollowed(): Followed {
  const raw = readStored();
  if (raw === cached.raw) return cached.followed;
  let followed = NOTHING;
  try {
    const parsed = followingFile.safeParse(JSON.parse(raw ?? "null"));
    if (parsed.success) {
      followed = { products: parsed.data.productSlugs, vendors: parsed.data.vendors };
    }
  } catch {
    // Unreadable storage counts as an empty list.
  }
  cached = { raw, followed };
  return followed;
}

/** Saves the lists; throws a readable message, and keeps the old lists, when it cannot. */
function writeFollowed({ products, vendors }: Followed) {
  const unique = [...new Set(products)].sort();
  const uniqueVendors = [...new Set(vendors)].sort();
  if (unique.length > MAX_FOLLOWED) {
    throw new Error(`You can follow at most ${MAX_FOLLOWED} Products.`);
  }
  if (uniqueVendors.length > MAX_FOLLOWED_VENDORS) {
    throw new Error(`You can follow at most ${MAX_FOLLOWED_VENDORS} Vendors.`);
  }
  const file: FollowingFile = { version: 1, productSlugs: unique, vendors: uniqueVendors };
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

/** The followed Product and Vendor slugs, re-rendering when they change. */
export function useFollowed(): Followed {
  return useSyncExternalStore(subscribe, readFollowed, () => NOTHING);
}

/** The followed Product slugs, re-rendering when they change. */
export function useFollowedProductSlugs(): readonly string[] {
  return useFollowed().products;
}

export type FollowKind = keyof Followed;

export function follow(kind: FollowKind, slug: string) {
  const followed = readFollowed();
  writeFollowed({ ...followed, [kind]: [...followed[kind], slug] });
}

export function unfollow(kind: FollowKind, slug: string) {
  const followed = readFollowed();
  writeFollowed({ ...followed, [kind]: followed[kind].filter((s) => s !== slug) });
}

export const followProduct = (slug: string) => follow("products", slug);
export const unfollowProduct = (slug: string) => unfollow("products", slug);

/** The lists as the text of a downloadable file. */
export function exportFollowing(): string {
  const { products, vendors } = readFollowed();
  return JSON.stringify(
    { version: 1, productSlugs: [...products], vendors: [...vendors] } satisfies FollowingFile,
    null,
    2,
  );
}

/** Adds the Products and Vendors in an exported file; throws a readable message when the file is not one. */
export function importFollowing(text: string) {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("That file is not a Following export.");
  }
  const parsed = followingFile.safeParse(json);
  if (!parsed.success) throw new Error("That file is not a Following export.");
  const followed = readFollowed();
  writeFollowed({
    products: [...followed.products, ...parsed.data.productSlugs],
    vendors: [...followed.vendors, ...parsed.data.vendors],
  });
}
