# How it works

Git Tree = Paseo plugin split client/daemon. Client renders React Native UI with Paseo theme tokens; daemon runs local `git` commands against workspace directory; results over plugin RPC channel.

## Entry points

- `index.client.tsx` -> workspace panel `git-tree` in `workspace` + `explorer`; Command Center item `open-git-tree`.
- `index.server.ts` -> RPC handlers.
- `shared/git-tree.ts` -> Zod contracts.
- `shared/rescue-search.ts` -> pure reflog/orphan search parser, matchers, token editing (client + server).

## RPCs

| RPC | Purpose | Notes |
| --- | --- | --- |
| `git-tree.load` | Repo root, current branch/detached HEAD, `git status` entries, local branches with upstream/hash/subject, `user.name`. | Refreshes header, changes card, branch selector. |
| `git-tree.commits` | Paginated history. | Inputs: branch, order (`newest`, `oldest`, `day`, `author`), `noMerges`, `firstParent`, offset, limit. Default 200, max 500. |
| `git-tree.search` | Full-history commit search. | Inputs: branch/branches, structured filters (`text`, `exclude`, `authors`, `paths`, `branches`, `after`, `before`, `merge`), offset, limit. Default 100, max 200. Max 1,000 matches; 30 s timeout. |
| `git-tree.reflog` | Paginated reflog for `HEAD` + local branches. | Inputs: ref, structured filters (`text`, `exclude`, `actors`, `kinds`), offset, limit. Default 100, max 500. Filters applied before pagination. |
| `git-tree.rescue` | On-demand dangling commit scan. | `git fsck --dangling --no-progress`; max 500 dangling commit hashes; metadata for commits only; newest first. Default 100, max 200, 30 s timeout. |

## Client map

| Area | Files |
| --- | --- |
| Panel state, queries, derived graph, list, empty/error states | `client/git-tree-panel.tsx` |
| History toolbar, branch selector, search box, suggestions, results, chips | `client/git-tree-history-header.tsx` |
| Graph row, ref badges, merge badge, highlight animation | `client/git-tree-graph-row.tsx` |
| Header card, commit details, changes card, language overlay | `client/git-tree-cards.tsx` |
| Rescue overlay (reflog, kind/ref chips, orphan scan) | `client/git-tree-rescue.tsx`, `client/git-tree-rescue-helpers.ts` |
| Search query tokenizer, parser, operator catalog, suggestion editing | `client/git-tree-search-query.ts` |
| Client branch filter, graph match evaluation, grouping, highlighting | `client/git-tree-filters.ts` |
| Lane layout algorithm | `client/graph-layout.ts` |
| Theme/layout/RTL styles | `client/git-tree-styles.ts` |
| Shared helpers (status colors, order labels, error localization) | `client/git-tree-helpers.ts` |
| Translations | `client/i18n.ts`, `client/locales/` |

## Data flow

1. Open -> `git-tree.load`, then `git-tree.commits` for selected branch/order/filters.
2. History pages accumulate client-side; graph layout extends incrementally per page.
3. Commit search typing -> 250 ms debounce -> parse tokens to structured filters -> `git-tree.search` on daemon. Loaded-graph matches also evaluated client-side for highlighting + **Only matches**.
4. Rescue -> `git-tree.reflog` with selected ref + parsed search filters; orphan scan -> `git-tree.rescue` only on request; orphan filters client-side over returned list.
5. Git failures -> raw message + optional language-neutral codes (`historySortTimeout`, `searchTimeout`, `rescueScanTimeout`) localized client-side.

## Read-only and privacy

- Git runs with `LC_ALL=C`, `GIT_OPTIONAL_LOCKS=0`, read-only subcommands (`status`, `branch`, `log`, `for-each-ref`, `rev-parse`, `reflog show`, `fsck --dangling`).
- NEVER checkout, commit, fetch, push, staging, reset, file-content diff.
- Data stays in plugin RPC channel (daemon <-> client); no external requests, telemetry, stored credentials, custom env vars.
- Rescue copy buttons only touch clipboard.

## Known limits

- Branch filtering + reflog: local branches only; remote-tracking + stash reflogs excluded.
- No diff viewer, staging, committing, fetching, pushing, checkout.
- Working tree: status codes + paths only.
- Day/author grouping + collapsed headers apply to loaded commits.
- Orphan scans: dangling commits only; may timeout on huge repos.
- Search: max 1,000 matches + 30 s; huge histories may return timeout error.
