import { expect, test } from "bun:test";
import { findReleaseProblems } from "./check-release-pull-request.ts";

const ready = {
  headBranch: "release/v1.2.0",
  fromThisRepository: true,
  packageVersion: "1.2.0",
  changelog: "## [Unreleased]\n\n## [1.2.0] - 2027-01-01\n\n- A change.\n",
  tags: ["v1.0.0", "v1.1.0"],
};

test("a release branch with a new version and its notes is ready", () => {
  expect(findReleaseProblems(ready)).toEqual([]);
});

test.each([
  "feat/thing",
  "release/1.2.0",
  "release/v1.2",
  "release/v01.2.0",
  "release/v1.2.0-rc.1",
  "release/v1.2.0/extra",
  "x/release/v1.2.0",
  "release/v1.2.0\n",
  "hotfix/",
  "hotfix/a/b",
  "x/hotfix/thing",
  "hotfix/thing\n",
  "",
])("refuses the branch %j", (headBranch) => {
  expect(findReleaseProblems({ ...ready, headBranch })).toHaveLength(1);
});

test("a hotfix branch needs no new version", () => {
  const hotfix = { ...ready, headBranch: "hotfix/postgres-19", packageVersion: "1.1.0" };
  expect(findReleaseProblems(hotfix)).toEqual([]);
  expect(findReleaseProblems({ ...hotfix, packageVersion: "0.0.0" })).toEqual([]);
});

test("refuses a hotfix whose merge would make a release", () => {
  expect(findReleaseProblems({ ...ready, headBranch: "hotfix/thing" })).toHaveLength(1);
});

test.each(["release/v1.2.0", "hotfix/thing"])("refuses %j from a fork", (headBranch) => {
  expect(findReleaseProblems({ ...ready, headBranch, fromThisRepository: false })).toHaveLength(1);
});

test("names each thing that would stop the release", () => {
  expect(
    findReleaseProblems({
      ...ready,
      packageVersion: "1.1.0",
      changelog: "## [Unreleased]\n\n- A change.\n",
      tags: ["v1.2.0"],
    }),
  ).toEqual([
    "package.json says version 1.1.0, but the branch is for 1.2.0.",
    'CHANGELOG.md has no text under "## [1.2.0]".',
    "v1.2.0 is already released. Use a new version.",
  ]);
});
