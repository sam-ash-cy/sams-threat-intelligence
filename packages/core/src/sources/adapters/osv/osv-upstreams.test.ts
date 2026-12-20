import { expect, test } from "bun:test";
import { isFromBlockedUpstream, osvUpstreamFor } from "./osv-upstreams.ts";

test("names the upstream and licence from an ID's prefix", () => {
  expect(osvUpstreamFor("GHSA-7fh9-933g-885p")).toMatchObject({ licence: "CC-BY-4.0" });
  expect(osvUpstreamFor("RUSTSEC-2024-0001")?.licence).toBe("CC0-1.0");
  expect(osvUpstreamFor("USN-1234-1")).toMatchObject({ redistribute: "share-alike" });
  expect(osvUpstreamFor("openSUSE-SU-2024:1-1")?.name).toBe("SUSE / openSUSE");
  expect(osvUpstreamFor("DRUPAL-CORE-2018-002")?.licence).toBe("MIT");
});

test("an unlisted prefix has no upstream and is not blocked", () => {
  expect(osvUpstreamFor("NOPE-1")).toBeUndefined();
  expect(osvUpstreamFor("nodash")).toBeUndefined();
  expect(isFromBlockedUpstream("NOPE-1")).toBe(false);
});

test("a non-commercial upstream (Chainguard) is blocked, an open one is not", () => {
  expect(isFromBlockedUpstream("CGA-abcd-1234-efgh")).toBe(true);
  expect(isFromBlockedUpstream("GHSA-7fh9-933g-885p")).toBe(false);
});
