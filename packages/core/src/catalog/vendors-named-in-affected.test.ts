import { describe, expect, test } from "bun:test";
import { vendorsNamedInAffected } from "./vendors-named-in-affected.ts";

describe("vendorsNamedInAffected", () => {
  test("reads CPE vendor parts and CVE vendor names, and skips other kinds", () => {
    expect(
      vendorsNamedInAffected([
        { identifier: { kind: "cpe", cpe: "cpe:2.3:o:Microsoft:windows_10:1809:*:*:*:*:*:*:*" } },
        { identifier: { kind: "cve-name", vendor: "Fortinet, Inc.", product: "FortiOS" } },
        { identifier: { kind: "package", ecosystem: "npm", name: "left-pad" } },
        { identifier: { kind: "cpe", cpe: "cpe:2.3:a:*:anything:*" } },
        { identifier: { kind: "cpe", cpe: "not a cpe" } },
      ]),
    ).toEqual([
      { vendor: { kind: "cpe-vendor", value: "microsoft" }, product: "windows_10" },
      { vendor: { kind: "cve-vendor", value: "Fortinet, Inc." }, product: "FortiOS" },
    ]);
  });
});
