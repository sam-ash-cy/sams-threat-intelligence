/**
 * Checks a pull request into main: it must come from this repository's
 * `release/vX.Y.Z` branch, and that version must be ready to release, so the
 * release cannot fail after the merge. A `hotfix/` branch of this repository
 * needs no new version, and must not cause a release. CI runs it (.github/workflows/release-pull-request.yml).
 *
 *   HEAD_BRANCH=release/v1.0.0 HEAD_REPO=owner/name GITHUB_REPOSITORY=owner/name \
 *     bun scripts/check-release-pull-request.ts
 */
import { $ } from "bun";
import { readReleaseNotes } from "./print-release-notes.ts";

const RELEASE_BRANCH = /^release\/v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/;
const HOTFIX_BRANCH = /^hotfix\/[\w.-]+$/;

export function findReleaseProblems(pullRequest: {
  headBranch: string;
  fromThisRepository: boolean;
  packageVersion: string;
  changelog: string;
  tags: readonly string[];
}): string[] {
  const { headBranch, fromThisRepository, packageVersion, changelog, tags } = pullRequest;
  if (fromThisRepository && HOTFIX_BRANCH.test(headBranch)) {
    // CI on main releases any version that has no tag yet (ci.yml, "release").
    return packageVersion === "0.0.0" || tags.includes(`v${packageVersion}`)
      ? []
      : [
          `v${packageVersion} in package.json is not released yet, so this merge would release it. Use a release branch.`,
        ];
  }
  const version = RELEASE_BRANCH.exec(headBranch)?.[1];
  if (version === undefined || !fromThisRepository) {
    return [
      "Only a release/vX.Y.Z or hotfix/ branch of this repository can merge into main. " +
        "Change the base of this pull request to the current release branch (see CONTRIBUTING.md).",
    ];
  }
  const problems: string[] = [];
  if (packageVersion !== version) {
    problems.push(`package.json says version ${packageVersion}, but the branch is for ${version}.`);
  }
  if (readReleaseNotes(changelog, version) === "") {
    problems.push(`CHANGELOG.md has no text under "## [${version}]".`);
  }
  if (tags.includes(`v${version}`)) {
    problems.push(`v${version} is already released. Use a new version.`);
  }
  return problems;
}

if (import.meta.main) {
  const headRepo = process.env["HEAD_REPO"];
  const tagRefs = await $`git ls-remote --tags --refs origin`.quiet().text();
  const problems = findReleaseProblems({
    headBranch: process.env["HEAD_BRANCH"] ?? "",
    fromThisRepository: headRepo !== undefined && headRepo === process.env["GITHUB_REPOSITORY"],
    packageVersion: (await Bun.file("package.json").json()).version,
    changelog: await Bun.file("CHANGELOG.md").text(),
    tags: [...tagRefs.matchAll(/refs\/tags\/(.+)$/gm)].map((match) => match[1] ?? ""),
  });
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("Ready to merge into main.");
}
