import { expect, test } from "bun:test";
import { readReleaseNotes } from "./print-release-notes.ts";

const changelog = `# Changelog

## [Unreleased]

## [1.1.0] - 2027-01-02

### Added

- Second.

## [1.0.0] - 2027-01-01

- First.
`;

test("reads one version's section, first, last or empty", () => {
  expect(readReleaseNotes(changelog, "1.1.0")).toBe("### Added\n\n- Second.");
  expect(readReleaseNotes(changelog, "1.0.0")).toBe("- First.");
  expect(readReleaseNotes(changelog, "Unreleased")).toBe("");
});

test("a version without a section has no notes", () => {
  expect(readReleaseNotes(changelog, "1.1")).toBe("");
  expect(readReleaseNotes(changelog, "2.0.0")).toBe("");
});
