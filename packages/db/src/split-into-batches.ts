/** How many row IDs one statement takes, where each is one bind parameter. */
export const IDS_PER_STATEMENT = 5_000;

/** Splits `items` into slices of at most `size`, for statements with a bind-parameter limit. */
export function splitIntoBatches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
