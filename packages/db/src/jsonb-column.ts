import { sql } from "drizzle-orm";
import { customType } from "drizzle-orm/pg-core";

/**
 * A JSONB column that stores the same value on PGlite and on a Postgres server.
 *
 * Drizzle's own `jsonb` sends `JSON.stringify(value)` as the parameter. PGlite
 * passes that text through, but `Bun.sql` encodes a parameter by the column's
 * type, so the JSON text was encoded a second time and every value landed as a
 * JSONB *string* (`"{\"x\":1}"`). Reading back through Drizzle hid it, but SQL
 * on the value (`payload->>'id'`) saw nothing. Casting the parameter to text
 * first makes both drivers send plain JSON text, which Postgres parses.
 * Migration 0002 repairs rows written the old way.
 */
export const jsonb = customType<{ data: unknown; driverData: unknown }>({
  dataType: () => "jsonb",
  toDriver: (value) => sql`${JSON.stringify(value)}::text::jsonb`,
  // Both drivers already parse JSONB results.
  fromDriver: (value) => value,
});
