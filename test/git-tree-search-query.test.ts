import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  addSearchToken,
  applySearchSuggestion,
  getSearchSuggestions,
  isValidSearchDate,
  parseCommitSearchQuery,
  quoteSearchValue,
  removeSearchToken,
  splitSearchTokens,
} from "../client/git-tree-search-query";

describe("splitSearchTokens", () => {
  test("splits on whitespace preserving quoted values", () => {
    assert.deepEqual(splitSearchTokens("  fix   login bug "), ["fix", "login", "bug"]);
    assert.deepEqual(splitSearchTokens('author:"John Doe" path:"my file.ts"'), [
      'author:"John Doe"',
      'path:"my file.ts"',
    ]);
    assert.deepEqual(splitSearchTokens(""), []);
    assert.deepEqual(splitSearchTokens("   "), []);
    assert.deepEqual(splitSearchTokens('a "unterminated'), ["a", '"unterminated']);
  });
});

describe("quoteSearchValue", () => {
  test("quotes values with spaces and strips inner quotes", () => {
    assert.equal(quoteSearchValue("alice"), "alice");
    assert.equal(quoteSearchValue("John Doe"), '"John Doe"');
    assert.equal(quoteSearchValue('A "B" C'), '"A B C"');
  });
});

describe("isValidSearchDate", () => {
  test("accepts relative durations and parseable dates", () => {
    assert.equal(isValidSearchDate("7d"), true);
    assert.equal(isValidSearchDate("12H"), true);
    assert.equal(isValidSearchDate("2w"), true);
    assert.equal(isValidSearchDate("2026-03-01"), true);
    assert.equal(isValidSearchDate("2026-03-01T10:00:00Z"), true);
    assert.equal(isValidSearchDate("not-a-date"), false);
    assert.equal(isValidSearchDate(""), false);
    assert.equal(isValidSearchDate("   "), false);
  });
});

describe("parseCommitSearchQuery", () => {
  test("returns inactive empty filters for blank input", () => {
    const parsed = parseCommitSearchQuery("   ");
    assert.equal(parsed.active, false);
    assert.equal(parsed.evaluableInGraph, true);
    assert.deepEqual(parsed.tokens, []);
    assert.deepEqual(parsed.filters, {
      text: [],
      exclude: [],
      authors: [],
      paths: [],
      branches: [],
      after: null,
      before: null,
      merge: "any",
    });
  });

  test("parses all supported operators and free text", () => {
    const parsed = parseCommitSearchQuery(
      'fix -wip author:Alice author:"Bob Dev" path:client/ path:"a b.ts" branch:feature branch:refs/heads/other after:2024-01-01 before:7d is:merge',
    );
    assert.equal(parsed.active, true);
    assert.equal(parsed.evaluableInGraph, false);
    assert.deepEqual(parsed.filters.text, ["fix"]);
    assert.deepEqual(parsed.filters.exclude, ["wip"]);
    assert.deepEqual(parsed.filters.authors, ["Alice", "Bob Dev"]);
    assert.deepEqual(parsed.filters.paths, ["client/", "a b.ts"]);
    assert.deepEqual(parsed.filters.branches, ["feature", "other"]);
    assert.equal(parsed.filters.after, "2024-01-01");
    assert.equal(parsed.filters.before, "7d");
    assert.equal(parsed.filters.merge, "only");
    assert.deepEqual(
      parsed.tokens.map((token) => token.kind),
      ["text", "exclude", "author", "author", "path", "path", "branch", "branch", "after", "before", "merge"],
    );
  });

  test("supports excluding merges and treats invalid operators as text", () => {
    const noMerge = parseCommitSearchQuery("is:no-merge");
    assert.equal(noMerge.filters.merge, "exclude");
    assert.equal(noMerge.evaluableInGraph, true);
    const noMerges = parseCommitSearchQuery("is:no-merges");
    assert.equal(noMerges.filters.merge, "exclude");
    const nomerges = parseCommitSearchQuery("IS:NOMERGES");
    assert.equal(nomerges.filters.merge, "exclude");

    const invalid = parseCommitSearchQuery("after:soon is:weird author: path:");
    assert.equal(invalid.filters.after, null);
    assert.equal(invalid.filters.merge, "any");
    assert.deepEqual(invalid.filters.paths, []);
    assert.deepEqual(invalid.filters.authors, []);
    assert.deepEqual(invalid.filters.text, ["after:soon", "is:weird", "author:", "path:"]);
    assert.ok(invalid.tokens.every((token) => token.kind === "text"));
  });

  test("handles empty exclusions, case-insensitive prefixes, and quoted text", () => {
    const parsed = parseCommitSearchQuery('AUTHOR:"Alice Dev" path:x "Hello World"');
    assert.deepEqual(parsed.filters.authors, ["Alice Dev"]);
    assert.deepEqual(parsed.filters.paths, ["x"]);
    assert.deepEqual(parsed.filters.text, ["hello world"]);
    assert.deepEqual(parsed.filters.exclude, []);

    const onlyDash = parseCommitSearchQuery("-");
    assert.deepEqual(onlyDash.filters.exclude, []);
    assert.deepEqual(onlyDash.filters.text, ["-"]);
    assert.equal(onlyDash.active, true);

    const emptyQuoted = parseCommitSearchQuery('""');
    assert.equal(emptyQuoted.active, false);
  });

  test("branch operator strips refs/heads prefix and lowercases is values", () => {
    const parsed = parseCommitSearchQuery("branch:refs/heads/main after:2024-05-06T12:00:00Z");
    assert.deepEqual(parsed.filters.branches, ["main"]);
    assert.equal(parsed.filters.after, "2024-05-06T12:00:00Z");
    assert.equal(parsed.filters.before, null);
  });
});

describe("search operator suggestions", () => {
  test("shows every operator when the query is empty", () => {
    assert.deepEqual(
      getSearchSuggestions("").map((suggestion) => suggestion.insert),
      [
        "author:",
        "path:",
        "branch:",
        "after:",
        "before:",
        "is:merge",
        "is:no-merge",
        "-",
      ],
    );
    assert.deepEqual(
      getSearchSuggestions("   ").map((suggestion) => suggestion.id),
      ["author", "path", "branch", "after", "before", "merge", "noMerge", "exclude"],
    );
  });

  test("filters by prefix and keeps value operators as hints until filled", () => {
    assert.deepEqual(
      getSearchSuggestions("aut").map((suggestion) => suggestion.insert),
      ["author:"],
    );
    assert.deepEqual(
      getSearchSuggestions("a").map((suggestion) => suggestion.insert),
      ["author:", "after:"],
    );
    assert.deepEqual(
      getSearchSuggestions("is").map((suggestion) => suggestion.insert),
      ["is:merge", "is:no-merge"],
    );
    assert.deepEqual(
      getSearchSuggestions("is:").map((suggestion) => suggestion.insert),
      ["is:merge", "is:no-merge"],
    );
    assert.deepEqual(getSearchSuggestions("is:merge"), []);
    assert.deepEqual(
      getSearchSuggestions("author:").map((suggestion) => suggestion.insert),
      ["author:"],
    );
    assert.deepEqual(getSearchSuggestions("author:Ana"), []);
    assert.deepEqual(getSearchSuggestions("path:").map((suggestion) => suggestion.insert), [
      "path:",
    ]);
  });

  test("handles exclusions, quotes, and completed tokens", () => {
    assert.deepEqual(
      getSearchSuggestions("-").map((suggestion) => suggestion.insert),
      ["-"],
    );
    assert.deepEqual(getSearchSuggestions("-wip"), []);
    assert.deepEqual(getSearchSuggestions("fix"), []);
    assert.deepEqual(getSearchSuggestions("fix "), []);
    assert.deepEqual(getSearchSuggestions('"author:Ana'), []);
    assert.deepEqual(
      getSearchSuggestions('author:"Ana Dev" pa').map((suggestion) => suggestion.insert),
      ["path:"],
    );
  });

  test("replaces the partial token and adds a space only after complete operators", () => {
    const author = getSearchSuggestions("aut")[0];
    const merge = getSearchSuggestions("is:m")[0];
    const path = getSearchSuggestions("path:")[0];
    assert.ok(author);
    assert.ok(merge);
    assert.ok(path);

    assert.equal(applySearchSuggestion("", author), "author:");
    assert.equal(applySearchSuggestion("fix aut", author), "fix author:");
    assert.equal(applySearchSuggestion("author:", author), "author:");
    assert.equal(applySearchSuggestion("", merge), "is:merge ");
    assert.equal(applySearchSuggestion("fix is", merge), "fix is:merge ");
    assert.equal(applySearchSuggestion('author:"Ana Dev" pa', path), 'author:"Ana Dev" path:');
  });
});

describe("token editing helpers", () => {
  test("adds tokens trimming whitespace", () => {
    assert.equal(addSearchToken("", "after:7d"), "after:7d");
    assert.equal(addSearchToken("  ", "after:7d"), "after:7d");
    assert.equal(addSearchToken("fix", "after:7d"), "fix after:7d");
    assert.equal(addSearchToken("  fix  ", "after:7d"), "fix after:7d");
  });

  test("removes the first matching token preserving quoted values", () => {
    assert.equal(
      removeSearchToken('author:"John Doe" path:x fix', 'author:"John Doe"'),
      "path:x fix",
    );
    assert.equal(removeSearchToken("fix bug fix", "fix"), "bug fix");
    assert.equal(removeSearchToken("fix bug", "missing"), "fix bug");
    assert.equal(removeSearchToken("", "fix"), "");
  });
});
