# History and graph

History card = main Git Tree area: virtualized, paginated commit list + optional lane graph + ordering/filter/search controls.

## Commit rows

- **Graph lane/node** (newest/oldest orders only) — colored dot + ring; lane color cycles Paseo theme palette (accent, success, warning, danger, muted) by lane slot.
- **Merge badge** — commit has >1 parent; colored with merged branch lane color.
- **Ref badges** — max 3 per row + `+N` badge for extras:
  - `HEAD` / `HEAD → branch` — accent.
  - Tags (`tag: v1.0`) — warning; `tag:` prefix stripped.
  - Local branches — lane color.
  - Remote/other refs — muted.
- **Subject** — single line.
- **Body preview** — one muted line if body exists; newlines -> ` · `.
- **Short hash**, **author**, **relative date**.

Select row -> details card (or under header on compact). First row selected by default until another commit picked.

## Graph behavior

- Colored lanes; straight/diagonal segments for parents, branches, merges.
- Merge reuses matching lane when applicable; merge node/badge = merged branch color.
- Graph shown for **Newest first** + **Oldest first** (drawn bottom-up).
- **By day** + **Author A-Z**: flat list, no graph lanes; commits under collapsible headers.

## Pagination

- 200 commits/page.
- Scrolling near end loads next page automatically; footer **Load more** while more exist.
- Footer: `N commits loaded` or `No more commits · N`.
- Header/History counts show loaded count + `+` while more pages exist.

## Ordering

Sort button in History header:

- **Newest first** (default) — commit date descending + graph.
- **Oldest first** — commit date ascending + graph.
- **By day** — grouped by local day, newest first. Click day header -> collapse/expand.
- **Author A-Z** — Spanish-aware collator (case-insensitive, numeric), newest first per author; grouped by author with collapsible headers.

Changing order clears previous manual commit selection. Collapse state resets on directory, branch filter, order, or history filter change.

## Branch selector

Branch button in toolbar -> dropdown with live search.

- **All branches** — commits reachable from all refs (default).
- **Local branches only** — row: branch name, current-branch dot, `upstream · hash` (or hash without upstream).
- Search filters by branch name/upstream, case-insensitive.
- Selecting branch -> history filtered to that local branch; also scopes full-history search unless search uses `branch:` operators.
- Local branches only; remote-only branches absent.

## Quick filter chips

One horizontally scrollable row: quick filters + active query-filter chips. Selected = highlighted.

- **Mine** -> toggles `author:<your git user name>` query token. Hidden if `git` lacks configured user name.
- **7 days** -> toggles `after:7d` token.
- **Current branch** -> toggles branch selector between current branch and all branches. Hidden when HEAD detached.
- **No merges** -> toggles `--no-merges` for history list.
- **First-parent** -> toggles `--first-parent` for history list.
- **Only matches** -> only while search active + evaluable on loaded graph (no `path:`/`branch:` operators). Enabled -> flat single-lane list of matching rows. Cleared with search.
- **Active filter chips** -> operator tokens from query (e.g. `author:Alice`, `after:7d`, `is:no-merge`) after divider; `X` removes. Free-text terms stay in search box.

`No merges`/`First-parent` apply to history list; full-history search uses `is:merge`/`is:no-merge`.

## Search highlight and match navigation

Search active -> matched loaded rows highlighted; non-matching dimmed (selected row never dimmed). Matched rows loaded -> up/down arrow buttons in search box cycle selection through matches, scroll list, briefly animate highlight (skipped if system requests reduced motion).

## Selected commit details

- Subject + dot in commit lane color.
- **Merge commit** badge if >1 parent; **Branch commit** if any ref points to local branch.
- Ref badges: full names, no truncation.
- **MESSAGE** — full body when present.
- **HASH** (short) + **FULL** (wrapped), selectable.
- **AUTHOR**, **DATE** (relative), **PARENTS** (7-char parent chips when present).

Search results/branch choices/order changes can reset/replace selection. Jump to search result -> loads pages until commit present, selects, scrolls, highlights ~2 s. See [Commit search](search.md).
