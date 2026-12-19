import type { GitCommit, GitCommitSearchFilters } from "../shared/git-tree";

type BranchLike = {
  name: string;
  upstream: string | null;
};

export type HighlightSegment = {
  text: string;
  matched: boolean;
};

export type HistoryGroup = {
  key: string;
  commits: GitCommit[];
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
  return `${commit.hash} ${commit.fullHash} ${commit.subject} ${commit.body} ${commit.refs.join(" ")}`.toLowerCase();
}

export function buildCommitSearchIndex(commits: GitCommit[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const commit of commits) {
    index.set(commit.fullHash, commitSearchText(commit));
  }
  return index;
}

function parseDateBound(value: string | null, endOfDay: boolean, nowSeconds: number): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const relative = /^(\d+)([hdw])$/i.exec(trimmed);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = (relative[2] ?? "d").toLowerCase();
    const seconds = unit === "h" ? 3600 : unit === "d" ? 86400 : 604800;
    return nowSeconds - amount * seconds;
  }
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = Date.parse(dateOnly ? `${trimmed}T00:00:00Z` : trimmed);
  if (!Number.isFinite(parsed)) return null;
  return Math.floor(parsed / 1000) + (dateOnly && endOfDay ? 86399 : 0);
}

export function matchCommitFilters(
  commits: GitCommit[],
  index: Map<string, string>,
  filters: GitCommitSearchFilters,
  nowSeconds = Math.floor(Date.now() / 1000),
): Set<string> {
  const text = filters.text.map((token) => token.toLowerCase()).filter(Boolean);
  const exclude = filters.exclude.map((token) => token.toLowerCase()).filter(Boolean);
  const authors = filters.authors.map((author) => author.toLowerCase()).filter(Boolean);
  if (text.length === 0 && exclude.length === 0 && authors.length === 0 && filters.merge === "any" && !filters.after && !filters.before) {
    return new Set<string>();
  }
  const after = parseDateBound(filters.after, false, nowSeconds);
  const before = parseDateBound(filters.before, true, nowSeconds);
  const matched = new Set<string>();
  for (const commit of commits) {
    const haystack = index.get(commit.fullHash) ?? "";
    if (text.some((token) => !haystack.includes(token))) continue;
    if (exclude.some((token) => haystack.includes(token))) continue;
    if (authors.length > 0) {
      const author = commit.author.toLowerCase();
      if (!authors.some((candidate) => author.includes(candidate))) continue;
    }
    if (filters.merge === "only" && commit.parents.length <= 1) continue;
    if (filters.merge === "exclude" && commit.parents.length > 1) continue;
    if (after !== null && commit.timestamp < after) continue;
    if (before !== null && commit.timestamp > before) continue;
    matched.add(commit.fullHash);
  }
  return matched;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function dayKey(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function buildHistoryGroups(commits: GitCommit[], grouping: "day" | "author"): HistoryGroup[] {
  const groups: HistoryGroup[] = [];
  let current: HistoryGroup | null = null;
  for (const commit of commits) {
    const key = grouping === "day" ? dayKey(commit.timestamp) : commit.author;
    if (!current || current.key !== key) {
      current = { key, commits: [] };
      groups.push(current);
    }
    current.commits.push(commit);
  }
  return groups;
}

export function highlightSegments(text: string, tokens: string[]): HighlightSegment[] {
  const needles = Array.from(new Set(tokens.map((token) => token.toLowerCase()).filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  );
  if (!text) return [];
  if (needles.length === 0) return [{ text, matched: false }];
  const lower = text.toLowerCase();
  const segments: HighlightSegment[] = [];
  let index = 0;
  while (index < text.length) {
    let bestPos = -1;
    let bestLen = 0;
    for (const needle of needles) {
      const pos = lower.indexOf(needle, index);
      if (pos === -1) continue;
      if (bestPos === -1 || pos < bestPos || (pos === bestPos && needle.length > bestLen)) {
        bestPos = pos;
        bestLen = needle.length;
      }
    }
    if (bestPos === -1) {
      segments.push({ text: text.slice(index), matched: false });
      break;
    }
    if (bestPos > index) segments.push({ text: text.slice(index, bestPos), matched: false });
    segments.push({ text: text.slice(bestPos, bestPos + bestLen), matched: true });
    index = bestPos + bestLen;
  }
  return segments;
}
