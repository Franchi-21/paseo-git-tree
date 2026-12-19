# Git Tree

Read-only Git workspace panel + Explorer tab for Paseo. Shows workspace repo's current branch/detached HEAD, working-tree status, local branches with upstream metadata, lane-based commit graph.

## How it works

Plugin asks Paseo daemon -> local `git` commands against active workspace directory. Daemon returns branch, status, commit, search results over Paseo plugin RPC channel; client renders with React Native primitives + Paseo theme tokens. Adds Command Center item -> open panel in workspace.

## Setup

Requires Paseo 0.21.5+ and `git` on daemon host `PATH`. No account, token, plugin settings, custom env vars, external services. Adapts to Paseo desktop, web, mobile clients incl. LTR/RTL.

## Capabilities

- Current branch/detached HEAD, commit count, branch count, working-tree status.
- Colored lane graph: commits, merges, branches, remote refs, tags.
- Local branches with upstream + commit metadata; live branch selector search.
- History: all branches or one local branch; newest first, oldest first, by day, by author; collapsible day/author groups.
- Quick filters: mine, last 7 days, current branch, no merges, first-parent, optional only-matches view + match navigation.
- Paginated history + daemon-side full-history search incl. unloaded commits: free text (hash, message, refs) + `author:`, `path:`, `branch:`, `is:merge`, `is:no-merge`, `after:`, `before:`, `-term`; intellisense operator suggestions with descriptions; active filter chips in one scrollable row; ranking; highlighting; paginated results.
- Selected commit: subject, body, full hash, author, date, parents, refs, merge/branch badges.
- Read-only rescue view: reflog timeline for HEAD + local branches; on-demand orphan commit scan; copyable hash + recovery commands.
- Languages: English, Arabic, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, Simplified Chinese, or Paseo app language.

## Data access and limitations

Reads local Git metadata, working-tree status, reflogs from selected workspace directory; read-only dangling-commit scan on demand. Results only to requesting connected Paseo client. No stored data, telemetry, external APIs, repo file modifications.

Read-only: no checkout, commit, fetch, push, staging, diff viewer. Rescue actions copy hashes/commands; never execute them. History filtering: local branches only. Working-tree changes: status codes + paths only, no file contents. Orphan scans: commits only; may time out on very large repos.
