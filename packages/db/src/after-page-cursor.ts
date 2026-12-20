import type { PageCursor } from "@sti/core";
import { and, type Column, eq, isNull, lt, or, type SQL } from "drizzle-orm";

/**
 * Rows after `cursor` in a list ordered "published DESC NULLS LAST, id DESC"
 * (ADR-0029): older ones, the same date with a lower ID, then undated ones.
 */
export function afterPageCursor(
  cursor: PageCursor,
  publishedAt: Column,
  id: Column,
): SQL | undefined {
  if (cursor.publishedAt === null) return and(isNull(publishedAt), lt(id, cursor.id));
  return or(
    lt(publishedAt, cursor.publishedAt),
    and(eq(publishedAt, cursor.publishedAt), lt(id, cursor.id)),
    isNull(publishedAt),
  );
}
