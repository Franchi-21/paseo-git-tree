---
name: git-workflow
description: "Use when creating branches, committing, merging, or opening pull requests in this repo."
---

# Git workflow

## Branch
- One branch = one task/change; split unrelated work into separate branches/PRs.
- Base from updated `main`: `git fetch origin && git switch main && git pull --ff-only`; `git switch -c <type>/<slug>`.
- Name: `<type>/<short-kebab-slug>` (`feat/`, `fix/`, `chore/`, `docs/`, `test/`, `refactor/`).
- Max 8 commits per branch; squash/rebase before PR.
- NEVER push directly to `main`.
- NEVER rewrite shared history; `--force-with-lease` only on your own unmerged branch.

## Commit
- Check `git status` + `git diff --staged`; stage only task files.
- Atomic commits: one logical change each.
- Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`; imperative subject <=72 chars.
- NEVER commit `node_modules/`, `.env*`, `reports/`, `.stryker-tmp/`, secrets, keys, tokens, personal paths.
- Version bump/release: use `change-version`; release notes via `md-compressor`.

## Verify
- Before commit/push: `npm run typecheck` + `npm test`; report actual output.
- Fix failures; NEVER claim green without running.

## Merge / update
- Before PR/merge: fetch + rebase/merge updated `main`; resolve conflicts; rerun typecheck + tests.
- Merge only when tests + review/CI pass; delete branch after merge.

## Pull request
- Push: `git push -u origin <branch>`; open with `gh pr create`.
- Body MUST have:
  - `Summary` — <=65 chars: goal + outcome.
  - `Changes` — bullets of what changed.
  - `Tests` — commands run + results (e.g. `npm run typecheck` -> pass; `npm test` -> 118 passed).
  - `Risks/Notes` — breaking changes, follow-ups, manual checks.
- Title: same type as commits; reference issue if any.
- Template:
```md
## Summary
<>=65 chars>

## Changes
- ...

## Tests
- `npm run typecheck` -> ...
- `npm test` -> ...

## Risks/Notes
- ...
```
- NEVER merge with failing/missing tests.
- NEVER open PR with >8 commits or unrelated changes.
