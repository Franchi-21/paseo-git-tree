# Changing the version

Semantic Versioning 2.0.0 ([semver.org](https://semver.org/)).

## Source of truth

- `VERSION` = current version (`X.Y.Z`).
- `package.json` `version` + `package-lock.json` root `version` MUST match `VERSION`.
- `versions/<slug>.md` = release notes for each version; English, concise.

## Choosing the bump

- **MAJOR (`X.0.0`)**: breaking change for users/integrators; removed/renamed RPC/schema fields, incompatible manifest/behavior changes, requires newer incompatible Paseo.
- **MINOR (`1.Y.0`)**: backward-compatible feature/visible capability, or new optional RPC field.
- **PATCH (`1.0.Z`)**: backward-compatible bug fix, copy fix, performance/internal change; no new user-facing behavior.

Rules:
- Any breaking change -> MAJOR; else any new feature -> MINOR; else PATCH.
- Pre-releases: `X.Y.Z-beta.N`, increment `N` per pre-release; stable drops suffix.
- `0.y.z` = initial development, anything may change; this project starts at `1.0.0`.

## Release notes file

- Path: `versions/<slug>.md`.
- Slug: lowercase version, non-alphanumeric runs -> `-`: `1.0.0` -> `1-0-0.md`; `1.2.0-beta.1` -> `1-2-0-beta-1.md`.
- Sections in order: `Breaking Changes` (only if any; state break + migration), `Important Changes`, `Minor Changes`. One line per change, English, concise.

## Release steps

1. Classify changes since last version.
2. Update `VERSION`.
3. Update `package.json` `version` + `package-lock.json` root `version` (top-level + `packages[""]`).
4. Create `versions/<slug>.md` with release notes.
5. Run `npm run typecheck` + `npm test`.
6. Commit (`chore: release X.Y.Z`) and push `main`; GitHub workflow `.github/workflows/release.yml` creates tag `vX.Y.Z` + GitHub Release from `versions/<slug>.md` (idempotent; skips existing release).

## Do not

- NEVER edit a released version file.
- NEVER bump without updating `VERSION`, `package.json`, and `package-lock.json`.
- NEVER edit a released GitHub Release/tag manually.
