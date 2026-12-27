# Contributing

Setting up, running and testing are in [docs/development.md](docs/development.md); the
security rules are in [docs/security.md](docs/security.md). Report a security problem
privately, as [SECURITY.md](SECURITY.md) says.

## How a change reaches main

```text
work branch  ──PR──▶  release/vX.Y.Z  ──PR──▶  main  ──▶  tag vX.Y.Z and a GitHub release
```

1. **Work.** Branch from the current `release/vX.Y.Z` branch and open the pull request
   into it. Add a line to "Unreleased" in [CHANGELOG.md](CHANGELOG.md).
2. **Prepare.** When the release is ready, one last pull request into the release branch
   sets `version` in `package.json` to `X.Y.Z` and puts the "Unreleased" lines under a new
   heading, `## [X.Y.Z] - YYYY-MM-DD`. Keep an empty "Unreleased" above it.
3. **Release.** Open a pull request from the release branch into `main`. Once it is merged
   and CI passes on `main`, CI creates the tag and the release, with that changelog section
   as its notes.

There is one branch per release, cut from `main`:

```sh
git fetch origin && git push origin origin/main:refs/heads/release/v1.0.0
```

A finished release branch stays: the branch rules stop its deletion.

## What the checks need

- **Into a release branch**: "Required checks" (every CI job), Gitleaks, bun audit, GitHub
  dependency review and CodeQL (its analysis and its result) pass.
- **Into main**: the same checks and "Release checks" pass. "Release checks" accepts only
  this repository's `release/vX.Y.Z` branch, whose version is the one in `package.json`, has
  a changelog section and is not tagged yet, or a `hotfix/` branch of this repository. One
  approval is needed too. Nobody can approve their own pull request, so a lone maintainer
  merges with "bypass rules". That skips the checks as well, so first see that both are green.

## Dependabot

Dependabot opens its pull requests into `main`, where "Release checks" fails. Move each one
to the current release branch, then merge it there:

```sh
gh pr edit <number> --base release/vX.Y.Z
```

## In an emergency

For an urgent fix, branch from `main` as `hotfix/<name>` and open the pull request straight
into `main`. It skips the release branch and the version check, not the tests, the other
checks or the approval. Add its line to "Unreleased" in the changelog: a hotfix makes no
release, so leave `version` alone, and the change goes out in the next one. To release a fix at once, cut a new patch
branch from `main` instead (such as `release/v1.0.1`), and take the steps above with only
that fix.

Give any other open release branch the fix too: make a
work branch from it, merge `origin/main` into that, settle the conflicts and open the pull
request from there.

If a check cannot pass, for example because GitHub Actions is down, only the admin role can
bypass the rules. On a release branch the bypass works only by merging a pull request. On
`main` GitHub would also let the admin push straight to it: merge a pull request there too.
The bypass skips the failed checks too, so say why in the pull request. CI
still has to pass on `main` before it makes the release; if it did not run, start it by hand
with `gh workflow run ci.yml --ref main`. If GitHub refuses to tag a commit because a workflow
file has changed on `main` since, make that release by hand:

```sh
git checkout <commit> && bun scripts/print-release-notes.ts > /tmp/notes.md
gh release create vX.Y.Z --target <commit> --title vX.Y.Z --notes-file /tmp/notes.md
```
