# Rescue: reflog and orphan commits

Open **Rescue** in header card -> read-only recovery view: **Recent activity** (reflog) + **Orphan commits**. Commands copied to clipboard; NEVER executed.

## Reflog timeline

Recent activity for `HEAD` + local branches, newest first. Remote-tracking refs, tags, stash reflogs excluded.

Per entry:

- **Kind badge** — Commit, Checkout, Reset, Rebase, Merge, Pull, Branch, Other; classified from git action prefix; colors: commit green, reset danger, rebase warning, checkout/merge/pull/branch accent, other muted.
- **Ref badge** — `HEAD` or branch name.
- **Short hash**, **date**, **action** (e.g. `commit: Add parser`), **subject** (max 2 lines), **actor** (committer name).
- **Copy hash** + **Copy command** -> `git branch rescue-<short-hash> <full-hash>`; toast confirms copy success/failure.

### Ref filter

Chips above list:

- **All refs**
- **HEAD**
- Each local branch

Server-side filter -> covers whole reflog. Selecting chip resets pagination.

### Kind filter

Second chip row:

- **All types**
- Commit, Checkout, Reset, Rebase, Merge, Pull, Branch, Other

Click kind -> replaces existing `kind:` tokens with `kind:<kind>`. **All types** -> removes all `kind:` tokens. Multiple `kind:` tokens stay active until chip replaces them.

### Reflog search

Server-side filter over whole reflog (200 ms debounce) before pagination -> matches not limited to loaded pages.

- Free text: hash, full hash, ref, action, subject, actor; case-insensitive; multiple terms AND.
- `kind:<kind>` — `commit`, `checkout`, `reset`, `rebase`, `merge`, `pull`, `branch`, `other`. Invalid values -> text.
- `actor:<name>` (alias `author:<name>`) — actor contains value, case-insensitive.
- `-<term>` — exclude entries whose searchable fields contain term.
- Quote values with spaces: `actor:"Alice Dev"`.

Hint in panel: `kind:reset, actor:name, -exclude`. Empty results with active search -> **No reflog entries match this search.** (not repo-empty message).

### Pagination and errors

- 100 entries/page; **Load more activity** while more exist.
- Section count: loaded entries + `+` when more exist.
- Load failure -> localized heading + raw error.
- `git reflog show --all` -> filter by ref + search filters -> sort newest first -> slice.

## Orphan commits

Orphan = commit reached by no branch, tag, reflog. NOT scanned automatically (`git fsck` can be slow).

1. Click **Scan for orphan commits** (later **Scan again**).
2. Plugin runs `git fsck --dangling --no-progress`; collects dangling commit hashes; loads metadata.
3. Results: short hash, relative date, subject, full hash, author, **Copy hash** / **Copy command**.
4. Default max 100 commits returned (server allows 200; scan collects max 500 hashes). Newest first; notice if truncated or hash cap hit.
5. Scan timeout: 30 s -> localized timeout message.
6. Commits only — not dangling tags, trees, blobs.

### Orphan search and filters

Found commits -> search box filters scan results **client-side** (no rescan per keystroke):

- Free text: short/full hash, subject, author; case-insensitive; terms AND.
- `author:<name>` (alias `actor:<name>`) — author contains value.
- `-<term>` — exclude commits whose searchable fields contain term.
- Quoted values with spaces supported.
- `kind:` tokens ignored.

Filter active -> count **Showing X of Y orphan commits**. No match -> **No orphan commits match this search.**; scan found nothing -> **No orphan commits found.** Clearing box restores full list.

## Read-only behavior

- NEVER creates branches, checks out commits, resets refs, writes repo.
- **Copy command** only writes `git branch rescue-<short> <full>` to clipboard; run manually if recovering.
- Lookups use `GIT_OPTIONAL_LOCKS=0`; no lock files or `lost-found`.
