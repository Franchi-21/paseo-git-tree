# Guide to publishing Git Tree in the Paseo plugin store

This guide summarizes Paseo's official publishing path and adapts it to the current state of this project. The concrete steps are: prepare the listing, publish the package on npm or push it to GitHub, and submit it to the Paseo plugin registry.

## 1. Current state of the project

Before publishing, these points need to be completed:

- `paseo-plugin.json` already has `id`, `name`, `description`, `requirements.paseo`, `icon` (`assets/icon.png`), and `media` with three Spanish screenshots in `assets/`. The screenshots are sanitized and contain no local system path; for the store, replace them or complement them with English screenshots, which are used as the default `media`.
- `package.json` still uses `name: "git-tree"`, `version: "0.0.0"`, and `private: true`. For npm, define a name under a publishable scope, set a real version, remove `private`, and add `repository`.
- `OVERVIEW.md` is already written as the listing page. It must not contain installation commands such as `paseo plugin add`, `npm install`, or `npm i`; the validator rejects them.
- The plugin has no runtime dependencies: everything in `devDependencies` is host-provided or development tooling. Paseo compiles TypeScript, so in principle no `build` or shrinkwrap is needed. If a runtime dependency is added later, generate the corresponding lock.
- The `.agents/` folder and `skills-lock.json` are local development tooling. They are already ignored by `.gitignore` and are not part of the npm package because of the `files` list in `package.json`.

## 2. Complete the listing and assets

### Screenshots and icon

Capture the default screenshots with Paseo set to **Settings → Language → English**, using a sample repository and no private data. For this plugin, show at least the desktop view with the graph, branches, and changes; optionally include a compact or mobile layout screenshot.

In the current project, the assets are in `assets/icon.png` (generated from `git-tree-icon.svg`), `assets/screenshot-desktop.png`, `assets/screenshot-search.png`, and `assets/screenshot-branches.png`, and they are already declared in `paseo-plugin.json`:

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

Accepted formats for `media`: PNG, JPG, JPEG, WebP, or GIF for images; MP4 or WebM for videos. Paths are relative to the manifest and must stay inside the plugin directory. The first element of `media` is the card thumbnail. Public HTTPS URLs must return HTTP 200 with the matching content type and a supported file extension.

If the `assets/` folder is added, include it in `files` in `package.json`:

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

Listing translations are optional. They go in `paseo-plugin.json` under `translations.<tag>`, with `name`, `description`, and/or `media`; `en` is not used as a translation key, and keys must be valid canonical language tags, such as `es` or `zh-CN`. The `OVERVIEW.md` page can also be translated with a sibling file such as `OVERVIEW.es.md` or `OVERVIEW.zh-CN.md`.

## 3. Choose the publication source

### Option A: publish on npm

1. Set the package identity using an npm scope you can publish to and a public GitHub repository:

```bash
npm pkg set name=@<scope>/<package> version=1.0.0 description="Commit graph, branches, and working tree status for each workspace"
npm pkg set repository.type=git repository.url=git+https://github.com/<owner>/<repo>.git
npm pkg delete private
```

The current registry requires a GitHub repository for listing ownership when publishing on npm, either through `package.json` or provenance.

2. Verify types and package contents:

```bash
npm run typecheck
npm pack --dry-run --ignore-scripts
```

Confirm that the file list includes `paseo-plugin.json`, the entrypoints (`index.client.*` and `index.server.*`), `client/`, `server/`, `shared/`, `OVERVIEW.md`, and `assets/` if present.

3. Authenticate and publish:

```bash
npm login
npm publish --access public
```

If runtime dependencies are added later, update the lock without running lifecycle scripts and convert it to a shrinkwrap before publishing:

```bash
npm install --package-lock-only --ignore-scripts
npm shrinkwrap
```

This is not needed in the current state because there are no runtime dependencies.

4. Test the published package on a test daemon:

```bash
paseo plugin install npm:@<scope>/<package>@1.0.0
paseo plugin ls
```

The plugin must reach the `running` state without errors.

### Option B: share through GitHub

Push the project to a public GitHub repository containing the manifest, entrypoints, all imported modules, `OVERVIEW.md`, the declared assets, and any dependency lock. A tag is optional, though one such as `v1.0.0` can be created so the reviewer approves an exact revision.

Because this plugin has no runtime dependencies or build step, it does not need `build` in `paseo-plugin.json`. If a runtime dependency installation is added in the future, commit a synchronized `package-lock.json` and declare a preparation command in the manifest such as:

```json
{
  "build": [["npm", "ci", "--omit=dev", "--ignore-scripts"]]
}
```

## 4. Submit to the Paseo plugin registry

1. Open the official submission form:

<https://github.com/getpaseo/plugins/issues/new?template=submit-plugin.yml>

Use the form so the issue receives the intake label.

2. Complete the submission:

- Title: the plugin name.
- **Source**: the published npm package name or the GitHub repository/folder URL. You can include a version or tag to review a specific revision; npm defaults to `latest`.
- Categories: the ones that fit the plugin.
- Description: include interface image URLs if they were not declared in `paseo-plugin.json`.

3. The bot opens a review PR. The reviewer inspects the artifact and dependencies without running plugin code, completes the listing, and records the exact approved version or commit. Publication requires meeting the registry's review policy, even when automated validation passes.

4. If changes are requested, reply on the review PR with the corrected version or revision or the requested image URLs. The reviewer updates the pin and the listing.

5. Once approved and published, the plugin appears in the store and users install it with the registry identifier:

```bash
paseo plugin add <owner>/<slug>
```

npm releases receive automatic update PRs. Git updates are submitted manually with the desired revision. Registry installations use the approved pin; direct npm or Git installations follow their own update rules.

## 5. Final checklist before submitting

- [ ] `npm run typecheck` passes without errors.
- [ ] `paseo-plugin.json` has `media` with at least one English screenshot and, if used, a valid `icon`.
- [ ] `package.json` does not have `private: true` and has a real version, publishable name, and `repository` when publishing on npm.
- [ ] `npm pack --dry-run --ignore-scripts` shows all required files and no local or sensitive files.
- [ ] `OVERVIEW.md` is up to date and contains no installation commands.
- [ ] The plugin installed from the published source reaches `running` in `paseo plugin ls`.
- [ ] The panel was tested on desktop and compact layouts, in light and dark themes, and commit search, branch filter, history order, load more, and commit details were checked.
- [ ] There are no absolute paths, user names, tokens, keys, or personal data in public repository files.
