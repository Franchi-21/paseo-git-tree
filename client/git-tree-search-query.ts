import type { GitCommitSearchFilters } from "../shared/git-tree";
import type { MessageKey } from "./i18n";

export type ParsedSearchTokenKind =
  | "text"
  | "exclude"
  | "author"
  | "path"
  | "branch"
  | "after"
  | "before"
  | "merge";

export type ParsedSearchToken = {
  raw: string;
  kind: ParsedSearchTokenKind;
  value: string;
};

export type ParsedSearchQuery = {
  filters: GitCommitSearchFilters;
  tokens: ParsedSearchToken[];
  active: boolean;
  evaluableInGraph: boolean;
};

export function splitSearchTokens(raw: string): string[] {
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

export function isValidSearchDate(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^\d+[hdw]$/i.test(trimmed)) return true;
  return Number.isFinite(Date.parse(trimmed));
}

export function parseCommitSearchQuery(raw: string): ParsedSearchQuery {
  const tokens: ParsedSearchToken[] = [];
  const filters: GitCommitSearchFilters = {
    text: [],
    exclude: [],
    authors: [],
    paths: [],
    branches: [],
    after: null,
    before: null,
    merge: "any",
  };

  for (const rawToken of splitSearchTokens(raw)) {
    if (rawToken.startsWith("-") && rawToken.length > 1) {
      const value = unquote(rawToken.slice(1));
      if (value) {
        tokens.push({ raw: rawToken, kind: "exclude", value });
        filters.exclude.push(value.toLowerCase());
      }
      continue;
    }
    const colon = rawToken.indexOf(":");
    if (colon > 0) {
      const prefix = rawToken.slice(0, colon).toLowerCase();
      const rawValue = rawToken.slice(colon + 1);
      const value = unquote(rawValue).trim();
      const lowerValue = value.toLowerCase();
      if (prefix === "author" && value) {
        tokens.push({ raw: rawToken, kind: "author", value });
        filters.authors.push(value);
        continue;
      }
      if (prefix === "path" && value) {
        tokens.push({ raw: rawToken, kind: "path", value });
        filters.paths.push(value);
        continue;
      }
      if (prefix === "branch" && value) {
        const branch = value.startsWith("refs/heads/") ? value.slice("refs/heads/".length) : value;
        tokens.push({ raw: rawToken, kind: "branch", value: branch });
        filters.branches.push(branch);
        continue;
      }
      if ((prefix === "after" || prefix === "before") && isValidSearchDate(value)) {
        tokens.push({ raw: rawToken, kind: prefix, value });
        filters[prefix] = value;
        continue;
      }
      if (prefix === "is" && (lowerValue === "merge" || lowerValue === "no-merge" || lowerValue === "no-merges" || lowerValue === "nomerges")) {
        const merge = lowerValue === "merge" ? "only" : "exclude";
        tokens.push({ raw: rawToken, kind: "merge", value: merge });
        filters.merge = merge;
        continue;
      }
    }
    const textValue = unquote(rawToken).toLowerCase();
    if (textValue) {
      tokens.push({ raw: rawToken, kind: "text", value: textValue });
      filters.text.push(textValue);
    }
  }

  return {
    filters,
    tokens,
    active: tokens.length > 0,
    evaluableInGraph: filters.paths.length === 0 && filters.branches.length === 0,
  };
}

export type SearchSuggestionId =
  | "author"
  | "path"
  | "branch"
  | "after"
  | "before"
  | "merge"
  | "noMerge"
  | "exclude";

export type SearchSuggestion = {
  id: SearchSuggestionId;
  label: string;
  insert: string;
  descriptionKey: MessageKey;
};

type SearchOperatorDefinition = SearchSuggestion & {
  match: string;
};

const SEARCH_OPERATORS: readonly SearchOperatorDefinition[] = [
  {
    id: "author",
    label: "author:",
    insert: "author:",
    match: "author:",
    descriptionKey: "searchOperatorAuthor",
  },
  {
    id: "path",
    label: "path:",
    insert: "path:",
    match: "path:",
    descriptionKey: "searchOperatorPath",
  },
  {
    id: "branch",
    label: "branch:",
    insert: "branch:",
    match: "branch:",
    descriptionKey: "searchOperatorBranch",
  },
  {
    id: "after",
    label: "after:",
    insert: "after:",
    match: "after:",
    descriptionKey: "searchOperatorAfter",
  },
  {
    id: "before",
    label: "before:",
    insert: "before:",
    match: "before:",
    descriptionKey: "searchOperatorBefore",
  },
  {
    id: "merge",
    label: "is:merge",
    insert: "is:merge",
    match: "is:merge",
    descriptionKey: "searchOperatorMerge",
  },
  {
    id: "noMerge",
    label: "is:no-merge",
    insert: "is:no-merge",
    match: "is:no-merge",
    descriptionKey: "searchOperatorNoMerge",
  },
  {
    id: "exclude",
    label: "-<text>",
    insert: "-",
    match: "-",
    descriptionKey: "searchOperatorExclude",
  },
];

function toSuggestion(operator: SearchOperatorDefinition): SearchSuggestion {
  return {
    id: operator.id,
    label: operator.label,
    insert: operator.insert,
    descriptionKey: operator.descriptionKey,
  };
}

function lastSearchToken(raw: string): { token: string; start: number; end: number } {
  if (!raw.trim() || /\s$/.test(raw)) {
    return { token: "", start: raw.length, end: raw.length };
  }
  let tokenStart = -1;
  let inQuotes = false;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index] ?? "";
    if (char === '"') {
      inQuotes = !inQuotes;
      if (tokenStart === -1) tokenStart = index;
      continue;
    }
    if (!inQuotes && /\s/.test(char)) {
      tokenStart = -1;
      continue;
    }
    if (tokenStart === -1) tokenStart = index;
  }
  const start = tokenStart === -1 ? raw.length : tokenStart;
  return { token: raw.slice(start), start, end: raw.length };
}

export function getSearchSuggestions(raw: string): SearchSuggestion[] {
  if (!raw.trim()) return SEARCH_OPERATORS.map(toSuggestion);
  if (/\s$/.test(raw)) return [];
  const { token } = lastSearchToken(raw);
  if (!token || token.startsWith('"')) return [];
  if (token.startsWith("-")) {
    return token === "-"
      ? SEARCH_OPERATORS.filter((operator) => operator.id === "exclude").map(toSuggestion)
      : [];
  }
  const lower = token.toLowerCase();
  const suggestions: SearchSuggestion[] = [];
  for (const operator of SEARCH_OPERATORS) {
    if (operator.id === "exclude") continue;
    const match = operator.match.toLowerCase();
    if (lower === match) {
      if (operator.insert.endsWith(":")) suggestions.push(toSuggestion(operator));
      continue;
    }
    if (match.startsWith(lower)) suggestions.push(toSuggestion(operator));
  }
  return suggestions;
}

export function applySearchSuggestion(raw: string, suggestion: SearchSuggestion): string {
  const { start } = lastSearchToken(raw);
  const prefix = raw.slice(0, start).replace(/\s+$/, "");
  const separator = prefix.length > 0 ? " " : "";
  const suffix = suggestion.insert.endsWith(":") || suggestion.insert === "-" ? "" : " ";
  return `${prefix}${separator}${suggestion.insert}${suffix}`;
}

export function quoteSearchValue(value: string): string {
  return /\s/.test(value) ? `"${value.replace(/"/g, "")}"` : value;
}

export function addSearchToken(query: string, token: string): string {
  const trimmed = query.trim();
  if (!trimmed) return token;
  return `${trimmed} ${token}`;
}

export function removeSearchToken(query: string, rawToken: string): string {
  const tokens = splitSearchTokens(query);
  const index = tokens.indexOf(rawToken);
  if (index === -1) return query;
  tokens.splice(index, 1);
  return tokens.join(" ");
}
