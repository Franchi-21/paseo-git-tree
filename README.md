# Git Tree

Git Tree is a read-only Paseo plugin that adds a Git workspace panel and Explorer tab. It shows the current branch or detached HEAD, working-tree status, local branches with upstream metadata, and a lane-based commit graph for the workspace repository.

## Features

- Workspace panel and Explorer tab, plus a Command Center item to open it.
- Colored lane graph for commits, merges, local branches, remote refs, and tags.
- History filter by local branch with live branch search.
- History ordering: newest first, oldest first, or by author with a flat list.
- Daemon-side commit search across the full repository history, beyond the loaded pages.
- Commit details with subject, full body, short and full hash, author, date, parents, and refs.
- Working-tree status with status codes and paths.
- Virtualized, paginated commit list for desktop and compact/mobile layouts.
- Paseo light and dark themes, adaptive layout, RTL support, and nine UI languages plus the app language.

## Requirements

- Paseo `>=0.21.5` (declared in `paseo-plugin.json`).
- `git` available on the daemon host's `PATH`.
- For local development: Node.js, npm, and the Paseo CLI.

The plugin needs no account, token, plugin settings, or custom environment variables.

## Architecture

The plugin uses Paseo's client/server boundary:

- `index.client.tsx` registers the workspace panel (`git-tree`) in `workspace` and `explorer` locations and the Command Center item `open-git-tree`.
- `index.server.ts` handles the plugin RPCs with Paseo's server context.
- `shared/git-tree.ts` defines the Zod contracts for `git-tree.load`, `git-tree.commits`, and `git-tree.search`.
- `server/git.ts` runs local `git` commands against the workspace directory. It supports paginated history, oldest-first and author sorting, and full-history search with a small in-memory scan cache.
- `client/` contains the React Native panel UI. It uses Paseo UI primitives and theme tokens only.

### Client modules

| File | Responsibility |
| --- | --- |
| `client/git-tree-panel.tsx` | Panel state, React Query hooks, graph derivation, layout, and state cards. |
| `client/git-tree-history-header.tsx` | History controls, sort dropdown, branch selector with search, and commit search results. |
| `client/git-tree-graph-row.tsx` | Commit row rendering, graph lanes and nodes, merge badge, and ref badges. |
| `client/git-tree-cards.tsx` | Header card, selected commit details, working-tree changes, and language overlay. |
| `client/git-tree-styles.ts` | Theme-, layout-, and direction-derived styles. |
| `client/git-tree-helpers.ts` | Constants, shared types, error localization, status colors, ref helpers, and palette selection. |
| `client/graph-layout.ts` | Pure lane layout algorithm for the commit graph. |
| `client/i18n.ts` and `client/locales/` | Translations for Arabic, English, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, and Simplified Chinese. |

### RPCs

| RPC | Purpose |
| --- | --- |
| `git-tree.load` | Reads repository root, current branch or detached HEAD, working-tree status, and local branches. |
| `git-tree.commits` | Loads paginated commit history for all branches or one local branch, with ordering. |
| `git-tree.search` | Searches commit metadata across the full history on the daemon. |

## Local development

From the plugin directory:

```bash
npm test
npm run mutation
npm run typecheck
paseo plugin install <absolute-path-to-plugin>
paseo plugin ls
paseo plugin reload git-tree
paseo plugin logs git-tree
```

Ensure plugins are enabled for the target daemon. When developing from a local folder, Paseo runs the plugin from that folder; run `paseo plugin reload git-tree` after source changes and read `paseo plugin logs git-tree` when debugging.

## Data and privacy

- The plugin is read-only: it does not run checkout, commit, fetch, push, staging, or file-content diff commands.
- It reads local Git metadata and working-tree status from the workspace directory passed by Paseo.
- Results are returned only to the connected Paseo client over the plugin RPC channel. There are no external API calls, telemetry, or stored credentials.
- Git subprocesses inherit the daemon environment and add `GIT_OPTIONAL_LOCKS=0` and `LC_ALL=C` so optional lock files are not created and error parsing stays locale-independent.
- The plugin defines no custom environment variables or secrets, and the repository contains no machine-specific paths or personal data in its source and documentation.

## Limitations

- History filtering covers local branches only.
- Working-tree entries show status code and path, not file contents.
- No diff viewer, staging, committing, fetching, pushing, or checkout.
- Search is limited to commit hash, author, subject, body, and refs.

## Documentation

- `OVERVIEW.md` contains the public listing copy intended for the Paseo plugin registry.
- `PRODUCT.md` records product context, users, capabilities, principles, and evidence.
- `docs/PUBLISHING.md` is a step-by-step guide for publishing this plugin through npm or Git and submitting it to the Paseo plugin registry.
