# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Primary: developers using Paseo to launch/supervise coding agents across one or more repos. Open workspace mid-task -> branch topology, recent history, pending changes without leaving Paseo. [inferred] Desktop primary; compact/mobile secondary check-ins.

## Product Purpose

Fast, visual, read-only Git overview per Paseo workspace: lane-based commit graph, searchable branch filter, commit details with full message bodies, working-tree status. Success: orient in repo in seconds; inspect commit/merge/branch tip without separate Git client.

## Positioning

Native Paseo workspace tab; powered by workspace local Git repo via daemon; Paseo theme tokens. Not standalone Git client, not code editor, not write surface.

## Operating Context

Open via "Git tree" workspace tab, Explorer tab, or Command Center "Open Git tree". Runs against Paseo-managed workspace directory on daemon host. Inspect local branches, remote/tag refs, merges, commit metadata/bodies, uncommitted changes. Branches may change locally outside panel -> refresh + branch search stay fast. No accounts, tokens, custom env vars, network. Only external tool: `git` on daemon host.

## Capabilities and Constraints

Read-only Git inspection via daemon-side `git` commands: current branch/detached HEAD, working-tree status, local branches with upstreams, paginated history (all branches or one local branch; newest first default, oldest first, by day, by author flat list; day/author collapsible groups), commit subject/body/parents/refs/author/timestamp/relative date. Daemon-side full-history search incl. unloaded commits: free text (hash, message, refs) + `author:`, `path:`, `branch:`, `is:merge`, `is:no-merge`, `after:`, `before:`, `-term`; intellisense operator suggestions with descriptions; ranked results; highlighting; active filter chips one scrollable row; offset pagination. Quick filters: mine, last 7 days, current branch, no merges, first-parent, optional only-matches graph view + match navigation. Read-only rescue view: paginated reflog timeline for HEAD + local branches with ref + kind/text/actor search filtering; on-demand dangling commit scan via `git fsck --dangling`; copyable hashes + `git branch rescue-…` commands, never executed. Branch selector live search. Client UI: React Native primitives + Paseo theme tokens only; no DOM, lucide, react-native-svg imports; 9 languages + app language. Requires Paseo >=0.21.5. No checkout, commit, fetch, staging, diff viewer, remote API calls in this version. [inferred] Local-branch-only history filtering acceptable.

## Brand Commitments

Product name: Git Tree. Inherits Paseo adaptive light/dark themes, typography scale, spacing, host UI chrome. User explicitly wants highly visual commit graph like GitKraken: colored lanes, clear nodes, readable branch/merge context, compact metadata, comfortable branch search. Keep visual ambition without copying GitKraken assets/chrome.

## Evidence on Hand

Plugin source: `index.client.tsx`, `index.server.ts`, `client/`, `server/`, `shared/`. Client split: `client/git-tree-panel.tsx` (state, queries, layout), `client/git-tree-graph-row.tsx` (row + ref badges), `client/git-tree-history-header.tsx` (history controls, branch selector, commit search), `client/git-tree-cards.tsx` (header, details, changes, language overlay), `client/git-tree-rescue.tsx` + `client/git-tree-rescue-helpers.ts` (reflog, orphan scan, copy), `client/git-tree-search-query.ts` + `client/git-tree-filters.ts` (operator parsing, match evaluation, grouping, highlighting), `client/git-tree-styles.ts`, `client/git-tree-helpers.ts`, `client/graph-layout.ts`, `client/i18n.ts` + locale catalogs (Arabic, English, Spanish, French, Japanese, Korean, Brazilian Portuguese, Russian, Simplified Chinese). Shared search logic: `shared/rescue-search.ts`. Daemon Git inspection: `server/git.ts`; RPC contracts: `shared/git-tree.ts`. Live Git data from real repos on daemon; no external brand assets, screenshots, testimonials yet.

## Product Principles

1. Read-only trust: never mutate user repo; inspect status/history only.
2. Topology first: graph primary artifact; branch/merge/ref relationships readable at a glance.
3. Progressive detail: dense rows for scanning; focused detail card for metadata/full message bodies.
4. Search over scrolling: branch selection with live search replaces long chip lists; long branch names readable.
5. Fit host: honor Paseo themes, typography scale, compact/mobile constraints.

## Accessibility & Inclusion

[inferred] Interactive rows/controls expose accessible roles + labels; text colors from Paseo theme tokens for light/dark contrast; compact layouts stack rather than clip. No formal WCAG/platform accessibility target confirmed.
