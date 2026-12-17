# Git Tree

Git Tree adds a read-only Git workspace panel and Explorer tab to Paseo. It shows the workspace repository's current branch or detached HEAD, working-tree status, local branches with upstream metadata, and a lane-based commit graph.

## How it works

The plugin asks the Paseo daemon to run local `git` commands against the active workspace directory. The daemon returns branch, status, commit, and search results over Paseo's plugin RPC channel, and the client renders them with React Native primitives and Paseo theme tokens. The plugin also adds a Command Center item for opening the panel in a workspace.

## Setup

Requires Paseo 0.21.5 or later and `git` available on the daemon host's `PATH`. No account, token, plugin settings, custom environment variables, or external services are needed. The panel adapts to Paseo's desktop, web, and mobile clients, including left-to-right and right-to-left layouts.

## Capabilities

- Shows current branch or detached HEAD, commit count, branch count, and working-tree status.
- Draws a colored lane graph for commits, merges, branches, remote refs, and tags.
- Lists local branches with upstream and commit metadata, with live search in the branch selector.
- Filters history to all branches or one local branch, ordered newest first, oldest first, or by author.
- Loads history in pages and searches the full history on the daemon, including commits not yet loaded.
- Shows commit subject, body, full hash, author, date, parents, refs, and merge or branch badges for the selected commit.
- Supports English, Arabic, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, and Simplified Chinese, or follows the Paseo app language.

## Data access and limitations

The plugin reads local Git metadata and working-tree status from the selected workspace directory. Results are sent only to the connected Paseo client that requested them. The plugin does not store data, send telemetry, call external APIs, or modify repository files.

It is read-only: there is no checkout, commit, fetch, push, staging, or diff viewer. History filtering covers local branches only. Working-tree changes are listed with status codes and paths, not file contents.
