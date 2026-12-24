import { afterAll, expect, test } from "bun:test";
import { createTestDb } from "../test-database.ts";
import {
  RESTORE_TEST_ACTION,
  readLastRestoreTestAt,
  recordAdminAudit,
} from "./admin-audit-store.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("reads when the restore test last passed", async () => {
  expect(await readLastRestoreTestAt(handle.db)).toBeNull();
  const entry = { action: RESTORE_TEST_ACTION, target: "sti", before: null, after: null };
  await recordAdminAudit(handle.db, { ...entry, at: new Date("2026-01-01T00:00:00Z") });
  await recordAdminAudit(handle.db, { ...entry, at: new Date("2026-06-01T00:00:00Z") });
  expect(await readLastRestoreTestAt(handle.db)).toEqual(new Date("2026-06-01T00:00:00Z"));
});
