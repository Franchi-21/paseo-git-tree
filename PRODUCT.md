# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Primary: developers who use Paseo to launch and supervise coding agents across one or more repositories. They open a workspace mid-task to understand branch topology, recent history, and pending changes without leaving Paseo. [inferred] Desktop is the primary workspace; compact and mobile clients are secondary check-ins.

## Product Purpose

Give every Paseo workspace a fast, visual, read-only Git overview: a lane-based commit graph, a searchable branch filter, commit details with full message bodies, and working-tree status. Success means a developer can orient themselves in a repository in seconds and inspect a commit, merge, or branch tip without switching to a separate Git client.

## Positioning

A native workspace tab inside Paseo, powered by the workspace's own local Git repository through the daemon and rendered with Paseo's theme tokens. It is not a standalone Git client, not a code editor, and not a write surface.

## Operating Context

Opened as the "Git tree" workspace tab or Explorer tab, or through Command Center "Open Git tree". Runs against a workspace directory managed by Paseo on the daemon host. Users inspect local branches, remote and tag references, merges, commit metadata and message bodies, and uncommitted changes. Branches may change locally outside the panel, so refresh and branch search must stay quick. No accounts, tokens, custom environment variables, or network access are required; the only external tool is `git` on the daemon host.

## Capabilities and Constraints

Read-only Git inspection through daemon-side `git` commands: current branch or detached HEAD, working-tree status, local branches with upstreams, paginated commit history across all branches or filtered to one local branch (newest first by default, oldest first, or sorted by author with a flat list), commit subject and body, parents, refs, author, and relative date. Commit search runs daemon-side across the full history and can find commits not yet loaded in the virtualized history list. The branch selector includes live search. Client UI uses React Native primitives and Paseo theme tokens only, with no DOM, lucide, or react-native-svg imports, and is localized in nine languages plus the app language. The plugin requires Paseo >=0.21.5. No checkout, commit, fetch, staging, diff viewer, or remote API calls in this version. [inferred] Local-branch-only history filtering is acceptable for the current plugin scope.

## Brand Commitments

Product name: Git Tree. Inherits Paseo's adaptive light and dark themes, typography scale, spacing, and host UI chrome. The user explicitly wants a highly visual commit graph in the spirit of GitKraken: colored lanes, clear nodes, readable branch and merge context, compact metadata, and comfortable branch search. Preserve that visual ambition without copying GitKraken assets or chrome.

## Evidence on Hand

Plugin source is organized under `index.client.tsx`, `index.server.ts`, `client/`, `server/`, and `shared/`. The client panel is split across `client/git-tree-panel.tsx` (state, queries, and layout), `client/git-tree-graph-row.tsx` (graph row and ref badges), `client/git-tree-history-header.tsx` (history controls, branch selector, and commit search), `client/git-tree-cards.tsx` (header, commit details, changes, and language overlay), `client/git-tree-styles.ts`, `client/git-tree-helpers.ts`, `client/graph-layout.ts`, and `client/i18n.ts` with locale catalogs for Arabic, English, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, and Simplified Chinese. Daemon Git inspection lives in `server/git.ts` and the RPC contracts in `shared/git-tree.ts`. Real repositories on the daemon provide live Git data; no external brand assets, screenshots, or testimonials exist yet.

## Product Principles

1. Read-only trust: never mutate the user's repository; inspect status and history only.
2. Topology first: the graph is the primary artifact; branch, merge, and ref relationships must be readable at a glance.
3. Progressive detail: dense rows for scanning, a focused detail card for commit metadata and full message bodies.
4. Search over scrolling: branch selection with live search replaces long chip lists and keeps long branch names readable.
5. Fit the host: honor Paseo themes, typography scale, and compact or mobile layout constraints.

## Accessibility & Inclusion

[inferred] Interactive rows and controls expose accessible roles and labels; text colors derive from Paseo theme tokens for light and dark contrast; compact layouts stack content rather than clipping. No formal WCAG or platform accessibility target has been confirmed yet.
