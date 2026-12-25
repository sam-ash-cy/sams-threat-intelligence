import { and, type Column, eq, isNull, lt, or, type SQL } from "drizzle-orm";

/**
 * Rows after the last row (`value`, `id`) in a list ordered "column DESC NULLS LAST, id DESC":
 * a lower value, the same value with a lower ID, then the rows with no value.
 */
export function afterPageCursor(
  value: Date | number | null,
  id: number,
  column: Column,
  idColumn: Column,
): SQL | undefined {
  if (value === null) return and(isNull(column), lt(idColumn, id));
  return or(lt(column, value), and(eq(column, value), lt(idColumn, id)), isNull(column));
}
