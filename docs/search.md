# Commit search

History toolbar search box searches **full repo history on Paseo daemon**, incl. commits not loaded in graph. Typing filters loaded graph immediately (matched highlight, others dim) + opens results panel with full-history matches.

Debounce: 250 ms before searching. Empty query clears results + turns off **Only matches**.

## Free text

Whitespace-separated terms = AND. Case-insensitive match against:

- short/full commit hash,
- subject + body,
- ref names (`HEAD -> main`, tags, branches, remote refs).

Author names NOT matched by free text -> use `author:`. Quote values with spaces: `"auth bug"`, `author:"Alice Dev"`.

## Operators

| Token | Meaning |
| --- | --- |
| `author:Alice` | Author contains `Alice` (case-insensitive substring). Repeat -> multiple authors (OR). |
| `path:client/` | Commit touched matching path; case-insensitive substring pathspec (`:(icase)*value*`), glob metacharacters escaped. Repeatable. |
| `branch:feature` | Only commits reachable from local branch. Accepts `refs/heads/feature`. Repeatable (OR). Overrides branch selector. |
| `after:2024-01-01` | Commits after date or relative duration (`7d`, `12h`, `2w`). |
| `before:2024-03-01` | Commits before date or relative duration (date-only -> end of day). |
| `is:merge` | Only merge commits (>1 parent). |
| `is:no-merge` | Exclude merge commits. Aliases: `is:no-merges`, `is:nomerges`. |
| `-term` | Exclude commits with `term` in searchable fields. Quoted values: `-"work in progress"`. |

- Operator prefixes case-insensitive; values preserve content.
- Invalid operator values -> plain free text (e.g. `after:soon`, `author:`).
- Multiple text/exclude/author/path/date terms -> AND; repeated `author:`/`path:`/`branch:` -> OR within category.
- Branch selector scopes search without `branch:`; `branch:` wins.
- `path:`/`branch:` run server-side; not evaluable on loaded graph -> **Only matches** + graph match navigation hidden while present.

## Suggestions and keyboard

Focus search box -> operator suggestions + short descriptions matching current token prefix.

- `ArrowDown`/`ArrowUp` cycle; `Tab` inserts highlighted.
- `Enter` inserts suggestion if list open; else selects first search result.
- `Escape` blurs box + closes suggestions.
- Click suggestion -> insert at cursor token position; trailing space after complete operators.
- `X` clears query, results, **Only matches**.

## Quick filter chips

Chip row under toolbar mirrors common queries:

- **Mine** ↔ `author:<your name>`
- **7 days** ↔ `after:7d`
- **Current branch** ↔ branch selector = current branch
- **No merges** / **First-parent** ↔ history-list options
- **Only matches** ↔ hide non-matching loaded rows

Active operator tokens also appear as removable chips (except free text; except tokens represented by active Mine/7 days chips). Removing chip deletes token. Details: [History and graph](history-and-graph.md).

## Results panel

Opens under toolbar while box focused or query active:

- **Suggestions** — focused + partial operator token.
- **Searching the full history…** — pending.
- **Results** — lane color dot, subject + body snippet with matched highlight, short hash, author, date. 50 results/page; **Load more results**.
- **Empty** — `No commits match "<query>"`.
- **Errors** — raw Git error or localized timeout (`Search took too long. Try fewer terms.`).

Select result -> clear search, set selected commit, load pages until commit present, scroll, flash highlight (~2 s).

## Ranking

Server matches sorted by relevance score, then newest first:

- hash prefix: +100 per matching text token,
- subject: +20,
- body/refs: +5.

## Limits

- Max 1,000 matches scanned per query.
- Timeout after 30 s -> timeout error code.
- Max 200 results/page (UI requests 50).
- Author matching explicit via `author:`; free text excludes author names.
