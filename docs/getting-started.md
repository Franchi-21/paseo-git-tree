# Getting started

Git Tree = read-only Git view for Paseo workspace. Runs against workspace directory on Paseo daemon host; reads local Git metadata. NEVER changes branches, commits, files, staging.

## Opening the panel

- Open **Git tree** workspace tab or Explorer tab.
- Or Command Center -> **Open Git tree** in workspace.
- Panel title: `Git: <workspace name>` when workspace selected.

Requirements: Paseo `>=0.21.5`; `git` on daemon host `PATH`. No login, token, plugin settings, env vars.

## Screen layout

**Desktop**

- **Header card**: top, full width.
- **History card**: main column — history controls, search, quick chips, commit list/graph.
- **Side column**: right; selected commit details + working tree changes stacked.

**Compact / mobile**

- Single scrolling list: header -> selected commit details -> history controls -> commit list -> changes.
- Virtualized history list for long histories.

## Header card

- **Workspace/repo path** — workspace name + resolved Git repo root (or workspace directory if not a Git repo).
- **Rescue** — opens read-only [rescue view](rescue.md). Shown only inside Git repo.
- **Language** — opens language chooser. **App (language)** = follow Paseo; or pick Arabic, English, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, Simplified Chinese. Arabic -> RTL.
- **Refresh** — reloads repository summary + loaded history list; label `Refreshing…` while requests in flight.
- **Stat cards** (inside Git repo):
  - **Current branch** — branch name or `HEAD <hash> (detached)`.
  - **Commits** — loaded history count; `+` while more pages exist.
  - **Changes** — working-tree status entry count.
  - **Branches** — local branch count.

## Working tree changes

**Changes** card lists `git status` entries: status code + path.

- Clean repo -> **Working tree clean**.
- Max 100 entries listed; extras summarized as `+N more changes…`.
- Status colors: deleted/unmerged -> danger; untracked -> muted; added -> success; rest -> warning.
- Only status codes/paths; no file contents/diffs.

## Empty and error states

- Not a Git repo -> **This workspace isn't a Git repository** + directory path.
- Unborn repo (no commits) -> **No commits yet.**
- Load failure -> error + **Retry** button.
- Long sort/search -> localized timeout message.

## Read-only guarantee

Only read-only Git inspection commands. Rescue copies hashes/commands to clipboard; NEVER executes them. Commands/privacy: [How it works](how-it-works.md).
