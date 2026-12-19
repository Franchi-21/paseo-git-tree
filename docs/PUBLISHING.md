# Guide to publishing Git Tree in the Paseo plugin store

Paseo publishing path adapted to this repo: prepare listing -> publish package on npm or push to GitHub -> submit to Paseo plugin registry.

## 1. Current state of the project

Complete before publishing:

- `paseo-plugin.json`: has `id`, `name`, `description`, `requirements.paseo`, `icon` (`assets/icon.png`), `media` with 3 Spanish screenshots in `assets/`. Screenshots sanitized, no local system path; for store, replace/complement with English screenshots (default `media`).
- `package.json`: uses `name: "git-tree"`, `version: "0.0.0"`, `private: true`. For npm: define publishable scoped name, set real version, remove `private`, add `repository`.
- `OVERVIEW.md`: listing page. MUST NOT contain installation commands (`paseo plugin add`, `npm install`, `npm i`); validator rejects them.
- No runtime dependencies: all `devDependencies` host-provided/dev tooling. Paseo compiles TypeScript -> no `build`/shrinkwrap needed. If runtime dependency added later: generate lock.
- `.agents/skills/impeccable/` + `skills-lock.json`: local dev tooling; ignored by `.gitignore`; excluded from npm package via `package.json` `files`.

## 2. Complete the listing and assets

### Screenshots and icon

Default screenshots: Paseo **Settings → Language → English**; sample repo; no private data. Show desktop graph/branches/changes; optional compact/mobile layout.

Assets: `assets/icon.png` (from `git-tree-icon.svg`), `assets/screenshot-desktop.png`, `assets/screenshot-search.png`, `assets/screenshot-branches.png`; declared in `paseo-plugin.json`:

```json
{
  "id": "git-tree",
  "name": "Git Tree",
  "description": "Commit graph, branches, and working tree status for each workspace",
  "icon": "assets/icon.png",
  "media": [
    "assets/screenshot-desktop.png",
    "assets/screenshot-search.png",
    "assets/screenshot-branches.png"
  ],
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

Push to public GitHub repo with manifest, entrypoints, all imported modules, `OVERVIEW.md`, declared assets, any dependency lock. Tag optional; e.g. `v1.0.0` for reviewer to approve exact revision.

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
- **Source**: published npm package name or GitHub repo/folder URL. Can include version/tag; npm defaults to `latest`.
- Categories: fitting ones.
- Description: interface image URLs not declared in `paseo-plugin.json`.

3. Bot opens review PR. Reviewer inspects artifact + dependencies without running plugin code; completes listing; records exact approved version/commit. Publication requires registry review policy even if automated validation passes.

4. Changes requested -> reply on review PR with corrected version/revision/image URLs; reviewer updates pin + listing.

5. Approved + published -> plugin in store; install with registry identifier:

```bash
paseo plugin add <owner>/<slug>
```

npm releases -> automatic update PRs. Git updates -> manual submission with desired revision. Registry installs use approved pin; direct npm/Git installs follow their own update rules.

## 5. Final checklist before submitting

- [ ] `npm run typecheck` passes.
- [ ] `paseo-plugin.json` `media` has >=1 English screenshot + valid `icon` if used.
- [ ] `package.json` has no `private: true`; real version, publishable name, `repository` for npm.
- [ ] `npm pack --dry-run --ignore-scripts` shows required files, no local/sensitive files.
- [ ] `OVERVIEW.md` up to date, no installation commands.
- [ ] Installed published source reaches `running` in `paseo plugin ls`.
- [ ] Tested desktop + compact layouts, light + dark themes, commit search, branch filter, history order, load more, commit details.
- [ ] No absolute paths, user names, tokens, keys, personal data in public repo files.
