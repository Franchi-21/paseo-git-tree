# Guide to publishing Git Tree in the Paseo plugin store

Paseo publishing path adapted to this repo: prepare listing -> publish package on npm or push to GitHub -> submit to Paseo plugin registry.

## 1. Current state of the project

Complete before publishing:

- `paseo-plugin.json`: has `id`, `name`, `description`, `requirements.paseo`, `icon` (`assets/icon.png`), `media` with 4 English screenshots in `assets/`, and `translations.es` with Spanish name, description, and 4 Spanish screenshots. Screenshots are sanitized: no local system path, username, or private data.
- `package.json`: uses `name: "git-tree"`, `version: "1.1.1"`, `private: true`. Current distribution path is the public GitHub repository and its releases. For npm: define a publishable scoped name, remove `private`, and add `repository`.
- `OVERVIEW.md` (English listing page) and `OVERVIEW.es.md` (Spanish translation): MUST NOT contain installation commands (`paseo plugin add`, `npm install`, `npm i`); validator rejects them.
- No runtime dependencies: all `devDependencies` are host-provided or development tooling (including Playwright for screenshots only). Paseo compiles TypeScript -> no `build`/shrinkwrap needed. If a runtime dependency is added later: generate lock.
- `scripts/screenshots/` + `assets/`: local tooling and listing assets; excluded from the npm package by `package.json` `files` (which includes `assets/` only).
- `.agents/skills/impeccable/` + `skills-lock.json`: local dev tooling; ignored by `.gitignore`; excluded from the npm package via `package.json` `files`.

## 2. Complete the listing and assets

### Screenshots and icon

Default screenshots must be in English under Paseo **Settings → Language → English**; localized screenshots belong in `translations.<locale>.media`. Screenshots use a synthetic sample repository with fictional authors, commit messages, and no private data.

They are generated automatically with `npm run screenshots` (`scripts/screenshots/capture.mjs`). The project skill `.agents/skills/feature-screenshots/SKILL.md` requires this workflow for every visible feature change and before releases:

- Playwright launches headless Chromium against a bundled Paseo web UI served by an isolated, temporary Paseo daemon (temporary home, free local port, `pluginsEnabled: true`, web UI enabled).
- A deterministic fixture repository is generated with fixed authors, relative dates, branches, merges, tags, local upstream metadata, reflog entries, dangling commits, and working-tree changes. On Linux, user namespaces (`unshare -rm`) mount it at `/srv/tienda-online` so no host path or username appears in the UI.
- The script runs the same four scenes in English (`en-US`) and Spanish (`es-AR`), in dark theme:
  1. `overview`: lane graph, quick filters, selected commit details, working-tree changes.
  2. `search`: full-history search with operators, active filter chips, ranked results, and highlights.
  3. `days`: `By day` grouping combined with the `No merges` quick filter.
  4. `rescue`: ref/kind-filtered reflog, `kind:reset` search, and orphan commit scan.
- It asserts that captured text contains no temporary/home path or system username, writes `assets/screenshot-{overview,search,days,rescue}-{en,es}.png`, and cleans up the temporary daemon and fixture.
- One-time setup: `npx playwright install chromium`. Requires Linux with user namespaces and a Paseo CLI that can run `daemon run` (the script detects the mounted CLI wrapper of a running AppImage; set `PASEO_CLI` to override). The script never touches the user's real daemon, home, or repositories. Use `KEEP_SCREENSHOT_TMP=1` to keep temporary files for debugging.

Assets: `assets/icon.png` (from `git-tree-icon.svg`), `assets/screenshot-overview-{en,es}.png`, `assets/screenshot-search-{en,es}.png`, `assets/screenshot-days-{en,es}.png`, `assets/screenshot-rescue-{en,es}.png`; declared in `paseo-plugin.json`:

```json
{
  "id": "git-tree",
  "name": "Git Tree",
  "description": "Commit graph, branches, and working tree status for each workspace",
  "icon": "assets/icon.png",
  "media": [
    "assets/screenshot-overview-en.png",
    "assets/screenshot-search-en.png",
    "assets/screenshot-days-en.png",
    "assets/screenshot-rescue-en.png"
  ],
  "translations": {
    "es": {
      "name": "Git Tree",
      "description": "Grafo de commits, ramas y estado del árbol de trabajo para cada espacio de trabajo",
      "media": [
        "assets/screenshot-overview-es.png",
        "assets/screenshot-search-es.png",
        "assets/screenshot-days-es.png",
        "assets/screenshot-rescue-es.png"
      ]
    }
  },
  "requirements": {
    "paseo": ">=0.21.5"
  }
}
```

Media formats: PNG/JPG/JPEG/WebP/GIF images; MP4/WebM videos. Paths relative to manifest, inside plugin directory. First `media` element = card thumbnail. Public HTTPS URLs: HTTP 200 + matching content type + supported file extension.

`assets/` present -> include in `package.json` `files`:

```json
"files": [
  "paseo-plugin.json",
  "OVERVIEW.md",
  "OVERVIEW.*.md",
  "index.client.ts",
  "index.client.tsx",
  "index.server.ts",
  "index.server.tsx",
  "client/",
  "server/",
  "shared/",
  "assets/"
]
```

Listing translations optional: `paseo-plugin.json` `translations.<tag>` with `name`, `description`, `media`; `en` not a translation key; keys = valid canonical language tags (e.g. `es`, `zh-CN`). `OVERVIEW.md` translations: sibling `OVERVIEW.es.md`, `OVERVIEW.zh-CN.md`.

## 3. Choose the publication source

### Option A: publish on npm

1. Set package identity (npm scope you can publish + public GitHub repo):

```bash
npm pkg set name=@<scope>/<package> version=1.0.0 description="Commit graph, branches, and working tree status for each workspace"
npm pkg set repository.type=git repository.url=git+https://github.com/<owner>/<repo>.git
npm pkg delete private
```

Current registry requires GitHub repository for listing ownership when publishing on npm (via `package.json` or provenance).

2. Verify types + package contents:

```bash
npm run typecheck
npm pack --dry-run --ignore-scripts
```

Confirm file list: `paseo-plugin.json`, entrypoints (`index.client.*`, `index.server.*`), `client/`, `server/`, `shared/`, `OVERVIEW.md`, `assets/` if present.

3. Authenticate + publish:

```bash
npm login
npm publish --access public
```

If runtime deps added later -> update lock without lifecycle scripts + convert to shrinkwrap:

```bash
npm install --package-lock-only --ignore-scripts
npm shrinkwrap
```

Not needed now (no runtime deps).

4. Test published package on test daemon:

```bash
paseo plugin install npm:@<scope>/<package>@1.0.0
paseo plugin ls
```

Plugin must reach `running` without errors.

### Option B: share through GitHub

Current path: push to public GitHub repo with manifest, entrypoints, all imported modules, `OVERVIEW.md`, localized `OVERVIEW.*.md`, declared assets, and any dependency lock. Pushing to `main` triggers `.github/workflows/release.yml`, which validates `VERSION` against `package.json` and `package-lock.json`, verifies `versions/<slug>.md`, runs typecheck/tests, and creates tag `vX.Y.Z` plus a GitHub Release. Use that tag/revision for registry submissions.

No runtime deps/build step -> no `build` in `paseo-plugin.json`. If runtime dependency install added: commit synchronized `package-lock.json` + manifest preparation command, e.g.:

```json
{
  "build": [["npm", "ci", "--omit=dev", "--ignore-scripts"]]
}
```

## 4. Submit to the Paseo plugin registry

1. Open official submission form:

<https://github.com/getpaseo/plugins/issues/new?template=submit-plugin.yml>

Form -> intake label.

2. Complete submission:

- Title: plugin name.
- **Source**: published npm package name or GitHub repo/folder URL. Can include version/tag; npm defaults to `latest`. For an update to an existing Git listing, include the desired revision/tag, e.g. `https://github.com/Franchi-21/paseo-git-tree/tree/v1.1.1`.
- Categories: fitting ones.
- Description: interface image URLs not declared in `paseo-plugin.json`, and that this is an update to the existing `franchi-21/git-tree` listing with the previous pinned revision if relevant.

3. Bot opens review PR. Reviewer inspects artifact + dependencies without running plugin code; completes listing; records exact approved version/commit. Publication requires registry review policy even if automated validation passes. For Git updates the reviewer compares the old and new commits and repins the record.

4. Changes requested -> reply on review PR with corrected version/revision/image URLs; reviewer updates pin + listing.

5. Approved + published -> plugin in store; install with registry identifier:

```bash
paseo plugin add <owner>/<slug>
```

npm releases -> automatic update PRs. Git updates -> manual submission with desired revision. Registry installs use approved pin; direct npm/Git installs follow their own update rules.

## 5. Final checklist before submitting

- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes.
- [ ] `npm run screenshots` completes; `paseo-plugin.json` `media` has English screenshots and `translations.es.media` has the Spanish set; icon valid.
- [ ] `VERSION`, `package.json`, and `package-lock.json` agree; `versions/<slug>.md` describes the release.
- [ ] `OVERVIEW.md` and `OVERVIEW.es.md` up to date, no installation commands.
- [ ] If publishing on npm: `package.json` has no `private: true`, publishable name, real version, `repository`; `npm pack --dry-run --ignore-scripts` shows required files, no local/sensitive files.
- [ ] Installed published source reaches `running` in `paseo plugin ls`.
- [ ] Tested desktop + compact layouts, light + dark themes, commit search, branches, history orders, filters, day grouping, rescue view, commit details.
- [ ] No absolute paths, user names, tokens, keys, personal data in public repo files or screenshots.
