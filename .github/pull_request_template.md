<!-- Base branch: the current release/vX.Y.Z, not main (only an urgent hotfix/ branch goes into main). See CONTRIBUTING.md. -->

## What

## Why

## How it was tested

## Checklist

- [ ] `bun run check` passes, and `bun run web:e2e` if the website changed
- [ ] New behaviour has a test
- [ ] `CHANGELOG.md` has a line under "Unreleased", if a Visitor or the Admin would notice the change
- [ ] Docs match: a key decision in `docs/architecture.md`, a new page in `docs/pages.md`, a new folder in `docs/folder-structure.md`
- [ ] A schema change has its migration (`bun run db:generate`)
- [ ] No secrets, `.env` files or personal details
