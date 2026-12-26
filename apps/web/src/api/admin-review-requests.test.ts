import { expect, test } from "bun:test";
import { adminAuditQuerySchema, adminSignInQuerySchema } from "@sti/core";
import { listQuery } from "./admin-review-requests.ts";

test("a filter value the server would refuse is left out, not sent", () => {
  expect(listQuery({ country: "G", ip: "unknown", offset: 25 }, adminSignInQuerySchema)).toBe(
    "?offset=25",
  );
  expect(listQuery({ country: "GB", ip: "203.0.113" }, adminSignInQuerySchema)).toBe(
    "?country=GB&ip=203.0.113",
  );
  expect(
    listQuery({ q: "x".repeat(201), action: "Bad", from: "2026-13-99" }, adminAuditQuerySchema),
  ).toBe("");
  expect(listQuery({ q: "CVE", from: "2026-12-01" }, adminAuditQuerySchema)).toBe(
    "?q=CVE&from=2026-12-01",
  );
});
