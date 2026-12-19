# Git Tree

Read-only Paseo plugin: Git workspace panel + Explorer tab -> current branch/detached HEAD, working-tree status, local branches with upstream metadata, lane-based commit graph.

## Features

- Workspace panel, Explorer tab, Command Center item "Open Git tree".
- Colored lane graph: commits, merges, local branches, remote refs, tags.
- History filter by local branch + live branch search.
- Order: newest first, oldest first, by day, by author (flat list); day/author grouped under collapsible headers.
- Quick filters: mine, last 7 days, current branch, no merges, first-parent, optional only-matches view + next/previous match navigation.
- Daemon-side full-history search: free text (hash, message, refs) + `author:`, `path:`, `branch:`, `is:merge`, `is:no-merge`, `after:`, `before:`, `-term`; operator suggestions with descriptions; active filter chips in one scrollable row; ranked matches; highlighted text; paginated results.
- Commit details: subject, full body, short/full hash, author, date, parents, refs.
- Read-only rescue view: reflog timeline for HEAD + local branches; on-demand orphan commit scan; copyable hashes + `git branch rescue-…` commands.
- Working-tree status: status codes + paths.
- Virtualized, paginated commit list: desktop + compact/mobile.
- Paseo light/dark themes, adaptive layout, RTL, 9 UI languages + app language.

## Requirements

- Paseo `>=0.21.5` (`paseo-plugin.json`).
- `git` on daemon host `PATH`.
- Local dev: Node.js, npm, Paseo CLI.

No account, token, plugin settings, or custom env vars.

## Architecture

Paseo client/server boundary:

- `index.client.tsx` -> workspace panel `git-tree` (`workspace`, `explorer` locations) + Command Center item `open-git-tree`.
- `index.server.ts` -> plugin RPCs via Paseo server context.
- `shared/git-tree.ts` -> Zod contracts: `git-tree.load`, `git-tree.commits`, `git-tree.search`, `git-tree.reflog`, `git-tree.rescue`.
- `server/git.ts` -> local `git` commands against workspace directory: paginated history, ordering/grouping helpers, no-merges/first-parent modes, structured full-history search with path filtering + ranking, reflog lookups, on-demand dangling-commit scans.
- `client/` -> React Native panel UI; Paseo UI primitives + theme tokens only.

### Client modules

| File | Responsibility |
| --- | --- |
| `client/git-tree-panel.tsx` | Panel state, React Query hooks, graph derivation, layout, state cards. |
| `client/git-tree-history-header.tsx` | History controls, sort dropdown, branch selector with search, commit search results. |
| `client/git-tree-graph-row.tsx` | Commit row rendering, graph lanes/nodes, merge badge, ref badges. |
| `client/git-tree-cards.tsx` | Header card, selected commit details, working-tree changes, language overlay. |
| `client/git-tree-styles.ts` | Theme-, layout-, direction-derived styles. |
| `client/git-tree-helpers.ts` | Constants, shared types, error localization, status colors, ref helpers, palette selection. |
| `client/git-tree-rescue.tsx` | Rescue overlay: reflog timeline, orphan commit scan, clipboard actions. |
| `client/git-tree-rescue-helpers.ts` | Reflog kind labels/colors, pagination constants, rescue command formatting. |
| `client/git-tree-search-query.ts` | Search query tokenizer/parser, operator catalog, intellisense suggestions, token editing. |
| `client/git-tree-filters.ts` | Branch filtering, client-side match evaluation, history grouping, result highlighting. |
| `client/graph-layout.ts` | Pure lane layout algorithm for commit graph. |
| `client/i18n.ts` + `client/locales/` | Arabic, English, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, Simplified Chinese. |

### RPCs

| RPC | Purpose |
| --- | --- |
| `git-tree.load` | Repo root, current branch/detached HEAD, working-tree status, local branches. |
| `git-tree.commits` | Paginated history: all branches or one local branch, with ordering. |
| `git-tree.search` | Daemon-side full-history search: structured filters (text, excludes, authors, paths, branches, merge state, dates), ranking, offset pagination. |
| `git-tree.reflog` | Paginated reflog for HEAD + local branches; ref + structured search filters. |
| `git-tree.rescue` | On-demand dangling commit scan + metadata. |

## Local development

From plugin directory:

```bash
npm test
npm run mutation
npm run typecheck
npm run screenshots
paseo plugin install <absolute-path-to-plugin>
paseo plugin ls
paseo plugin reload git-tree
paseo plugin logs git-tree
```

`npm run screenshots` regenerates the English/Spanish listing screenshots with Playwright against an isolated temporary Paseo daemon; see `docs/PUBLISHING.md` for prerequisites and details.

Ensure plugins enabled for target daemon. Local-folder dev runs plugin from that folder: `paseo plugin reload git-tree` after source changes; `paseo plugin logs git-tree` for debugging.

## Data and privacy

- Read-only: no checkout, commit, fetch, push, staging, or file-content diff commands.
- Reads local Git metadata, working-tree status, reflogs from workspace directory; runs read-only `git fsck --dangling` on demand for rescue scan. Rescue actions only copy hashes/commands to clipboard; plugin never executes them.
- Results -> connected Paseo client only over plugin RPC channel. No external API calls, telemetry, stored credentials.
- Git subprocesses inherit daemon env + `GIT_OPTIONAL_LOCKS=0`, `LC_ALL=C` -> no optional lock files; locale-independent error parsing.
- No custom env vars/secrets; no machine-specific paths or personal data in source/docs.

## Limitations

- History filtering: local branches only.
- Working-tree entries: status code + path only; no file contents.
- No diff viewer, staging, committing, fetching, pushing, checkout.
- Search covers hash, subject, body, refs, changed paths, branch scope, merge state, dates; author names matched only via `author:`. Max 1,000 matches per query; timeout on huge histories.
- Day/author groupings + collapsed chains apply to loaded commits.
- Rescue scans commits only (no dangling tags/trees/blobs), on demand, timeout on huge repos. Copies recovery commands; does not create branches/restore commits.
- Reflog: HEAD + local branches only; remote-tracking/stash reflogs excluded.

## Documentation

- `OVERVIEW.md` -> public listing copy for Paseo plugin registry.
- `PRODUCT.md` -> product context, users, capabilities, principles, evidence.
- `docs/README.md` -> user guides: getting started, history/graph, commit search, rescue, how it works.
- `docs/PUBLISHING.md` -> publish via npm or Git + submit to Paseo plugin registry.
