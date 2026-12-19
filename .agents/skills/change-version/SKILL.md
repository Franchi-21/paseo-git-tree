---
name: change-version
description: "Use when bumping this project's version, writing release notes for a version, or cutting a release. Applies SemVer per CHANGE-VERSION.md."
---

# Change version

- Read `CHANGE-VERSION.md`; follow verbatim.
- Source of truth: `VERSION` == `package.json` `version` == `package-lock.json` root `version` (top-level + `packages[""]`).
- Notes file: `versions/<slug>.md`; slug = lowercase version, non-alphanumeric runs -> `-` (`1.0.0` -> `1-0-0.md`; `1.2.0-beta.1` -> `1-2-0-beta-1.md`).
- Bump rule: breaking -> MAJOR (`X.0.0`) | feature -> MINOR (`1.Y.0`) | fix/internal -> PATCH (`1.0.Z`).
- Pre-releases: `X.Y.Z-beta.N`; stable drops suffix. `0.y.z` = unstable initial development; project starts at `1.0.0`.
- Steps:
  1. Classify changes since last version.
  2. Update `VERSION`.
  3. Sync `package.json` + `package-lock.json`.
  4. If there were user-facing changes since the last release, follow the `feature-screenshots` skill first: regenerate and inspect EN/ES screenshots and update `paseo-plugin.json` + overrides before cutting the release.
  5. Create `versions/<slug>.md` using the `md-compressor` skill: sections in order: `Breaking Changes` (omit if none; state break + migration), `Important Changes`, `Minor Changes`. English, concise, one line per change; preserve paths/commands/versions/negations.
  6. Run `npm run typecheck` + `npm test`.
  7. Commit `chore: release X.Y.Z`; push `main` -> `.github/workflows/release.yml` creates tag `vX.Y.Z` + GitHub Release from `versions/<slug>.md` (idempotent: skips if release exists).
- NEVER edit a released version file, tag, or release.
- NEVER bump only one version file.
