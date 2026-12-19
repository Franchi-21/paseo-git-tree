import type {
  GitReflogEntry,
  GitReflogKind,
  GitReflogSearchFilters,
  GitRescueCommit,
} from "./git-tree";

export const REFLOG_KINDS: readonly GitReflogKind[] = [
  "commit",
  "checkout",
  "reset",
  "rebase",
  "merge",
  "pull",
  "branch",
  "other",
];

export type ParsedRescueSearch = {
  filters: GitReflogSearchFilters;
  active: boolean;
};

function splitSearchTokens(raw: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inQuotes = false;
  for (const char of raw) {
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
      continue;
    }
    if (!inQuotes && /\s/.test(char)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}

function isReflogKind(value: string): value is GitReflogKind {
  return (REFLOG_KINDS as readonly string[]).includes(value);
}

export function parseRescueSearchQuery(raw: string): ParsedRescueSearch {
  const filters: GitReflogSearchFilters = {
    text: [],
    exclude: [],
    actors: [],
    kinds: [],
  };

  for (const rawToken of splitSearchTokens(raw)) {
    if (rawToken.startsWith("-") && rawToken.length > 1) {
      const value = unquote(rawToken.slice(1)).toLowerCase();
      if (value) filters.exclude.push(value);
      continue;
    }
    const colon = rawToken.indexOf(":");
    if (colon > 0) {
      const prefix = rawToken.slice(0, colon).toLowerCase();
      const value = unquote(rawToken.slice(colon + 1)).trim();
      const lower = value.toLowerCase();
      if ((prefix === "actor" || prefix === "author") && value) {
        filters.actors.push(value);
        continue;
      }
      if (prefix === "kind" && isReflogKind(lower)) {
        if (!filters.kinds.includes(lower)) filters.kinds.push(lower);
        continue;
      }
    }
    const text = unquote(rawToken).toLowerCase();
    if (text) filters.text.push(text);
  }

  const active =
    filters.text.length > 0 ||
    filters.exclude.length > 0 ||
    filters.actors.length > 0 ||
    filters.kinds.length > 0;
  return { filters, active };
}

export function matchesReflogSearch(
  entry: GitReflogEntry,
  filters: GitReflogSearchFilters,
): boolean {
  const text = filters.text.map((token) => token.toLowerCase()).filter(Boolean);
  const exclude = filters.exclude.map((token) => token.toLowerCase()).filter(Boolean);
  const actors = filters.actors.map((token) => token.toLowerCase()).filter(Boolean);
  if (text.length === 0 && exclude.length === 0 && actors.length === 0 && filters.kinds.length === 0) {
    return true;
  }
  if (filters.kinds.length > 0 && !filters.kinds.includes(entry.kind)) return false;
  if (actors.length > 0) {
    const actor = entry.actor.toLowerCase();
    if (!actors.some((candidate) => actor.includes(candidate))) return false;
  }
  const haystack = `${entry.fullHash} ${entry.hash} ${entry.ref} ${entry.action} ${entry.subject} ${entry.actor}`.toLowerCase();
  if (text.some((token) => !haystack.includes(token))) return false;
  if (exclude.some((token) => haystack.includes(token))) return false;
  return true;
}

export function matchesRescueSearch(
  commit: GitRescueCommit,
  filters: GitReflogSearchFilters,
): boolean {
  const text = filters.text.map((token) => token.toLowerCase()).filter(Boolean);
  const exclude = filters.exclude.map((token) => token.toLowerCase()).filter(Boolean);
  const actors = filters.actors.map((token) => token.toLowerCase()).filter(Boolean);
  if (text.length === 0 && exclude.length === 0 && actors.length === 0) return true;
  if (actors.length > 0) {
    const author = commit.author.toLowerCase();
    if (!actors.some((candidate) => author.includes(candidate))) return false;
  }
  const haystack = `${commit.fullHash} ${commit.hash} ${commit.subject} ${commit.author}`.toLowerCase();
  if (text.some((token) => !haystack.includes(token))) return false;
  if (exclude.some((token) => haystack.includes(token))) return false;
  return true;
}

export function filterRescueCommits<T extends GitRescueCommit>(
  commits: readonly T[],
  filters: GitReflogSearchFilters,
): T[] {
  return commits.filter((commit) => matchesRescueSearch(commit, filters));
}

export function setSearchKindToken(query: string, kind: GitReflogKind | null): string {
  const tokens = splitSearchTokens(query).filter(
    (token) => !token.toLowerCase().startsWith("kind:"),
  );
  if (kind) tokens.push(`kind:${kind}`);
  return tokens.join(" ");
}
