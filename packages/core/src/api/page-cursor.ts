import { z } from "zod";

/**
 * The cursor of a list sorted newest first: the last item's
 * published date and database ID, so the next page starts right after it.
 * Opaque to clients: send back `nextCursor` as `cursor`, unchanged.
 */
export interface PageCursor {
  readonly publishedAt: Date | null;
  readonly id: number;
  /** The last item's CVSS score, in a list sorted highest score first. */
  readonly score?: number | null;
}

const cursorJsonSchema = z.strictObject({
  p: z.iso.datetime({ offset: true }).nullable(),
  // Database IDs are Postgres integers.
  i: z.number().int().positive().max(2_147_483_647),
  s: z.number().min(0).max(10).nullable().optional(),
});

export function encodePageCursor(cursor: PageCursor): string {
  const json = JSON.stringify({
    p: cursor.publishedAt?.toISOString() ?? null,
    i: cursor.id,
    ...(cursor.score === undefined ? {} : { s: cursor.score }),
  });
  return btoa(json).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Reads a cursor, or returns null when it is not one we made. */
export function decodePageCursor(text: string): PageCursor | null {
  try {
    const json = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    const parsed = cursorJsonSchema.safeParse(JSON.parse(json));
    if (!parsed.success) return null;
    return {
      publishedAt: parsed.data.p === null ? null : new Date(parsed.data.p),
      id: parsed.data.i,
      ...(parsed.data.s === undefined ? {} : { score: parsed.data.s }),
    };
  } catch {
    return null;
  }
}

/** The `cursor` query field: a cursor from `nextCursor`, decoded. */
export const pageCursorSchema = z
  .string()
  .max(200)
  .transform((text, ctx) => {
    const cursor = decodePageCursor(text);
    if (cursor === null) {
      ctx.addIssue({ code: "custom", message: "must be a cursor from nextCursor" });
      return z.NEVER;
    }
    return cursor;
  });
