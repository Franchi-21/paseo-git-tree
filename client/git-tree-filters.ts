import type { GitCommit } from "../shared/git-tree";
import { MAX_VISIBLE_SEARCH_RESULTS } from "./git-tree-helpers";

type BranchLike = {
  name: string;
  upstream: string | null;
};

export function filterBranches<T extends BranchLike>(branches: T[], query: string): T[] {
  const queryText = query.trim().toLowerCase();
  if (!queryText) return branches;
  return branches.filter(
    (branch) =>
      branch.name.toLowerCase().includes(queryText) ||
      (branch.upstream ?? "").toLowerCase().includes(queryText),
  );
}

export function commitSearchTokens(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export function commitSearchText(commit: GitCommit): string {
  return `${commit.hash} ${commit.fullHash} ${commit.subject} ${commit.body} ${commit.author} ${commit.refs.join(" ")}`.toLowerCase();
}

export function buildCommitSearchIndex(commits: GitCommit[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const commit of commits) {
    index.set(commit.fullHash, commitSearchText(commit));
  }
  return index;
}

export function matchCommitHashes(
  commits: GitCommit[],
  index: Map<string, string>,
  tokens: string[],
): Set<string> {
  if (tokens.length === 0) return new Set<string>();
  const matched = new Set<string>();
  for (const commit of commits) {
    const haystack = index.get(commit.fullHash) ?? "";
    if (tokens.every((token) => haystack.includes(token))) {
      matched.add(commit.fullHash);
    }
  }
  return matched;
}

export function limitSearchResults<T>(
  results: T[],
  limit = MAX_VISIBLE_SEARCH_RESULTS,
): T[] {
  return results.slice(0, limit);
}
