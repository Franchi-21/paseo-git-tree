import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { GitReflogEntry, GitRescueCommit } from "../shared/git-tree";
import {
  REFLOG_KINDS,
  filterRescueCommits,
  matchesReflogSearch,
  matchesRescueSearch,
  parseRescueSearchQuery,
  setSearchKindToken,
} from "../shared/rescue-search";

const entry = (
  overrides: Partial<GitReflogEntry> = {},
): GitReflogEntry => ({
  fullHash: "a".repeat(40),
  hash: "aaaaaaa",
  ref: "HEAD",
  fullRef: "HEAD",
  action: "commit: Add parser",
  kind: "commit",
  subject: "Add parser",
  actor: "Alice",
  timestamp: 1700000000,
  ...overrides,
});

const commit = (overrides: Partial<GitRescueCommit> = {}): GitRescueCommit => ({
  fullHash: "b".repeat(40),
  hash: "bbbbbbb",
  subject: "Lost feature",
  author: "Bob",
  date: "1 day ago",
  timestamp: 1700000000,
  ...overrides,
});

describe("parseRescueSearchQuery", () => {
  test("returns inactive empty filters for blank input", () => {
    const parsed = parseRescueSearchQuery("   ");
    assert.equal(parsed.active, false);
    assert.deepEqual(parsed.filters, { text: [], exclude: [], actors: [], kinds: [] });
  });

  test("parses text, exclusions, actors, authors, and kinds", () => {
    const parsed = parseRescueSearchQuery(
      'fix -wip actor:Alice author:"Bob Dev" "auth bug" kind:reset kind:REBASE kind:invalid',
    );
    assert.equal(parsed.active, true);
    assert.deepEqual(parsed.filters.text, ["fix", "auth bug", "kind:invalid"]);
    assert.deepEqual(parsed.filters.exclude, ["wip"]);
    assert.deepEqual(parsed.filters.actors, ["Alice", "Bob Dev"]);
    assert.deepEqual(parsed.filters.kinds, ["reset", "rebase"]);
  });

  test("deduplicates kinds, ignores empty exclusions, and treats invalid operators as text", () => {
    const parsed = parseRescueSearchQuery('kind:reset kind:reset - author: after:soon');
    assert.deepEqual(parsed.filters.kinds, ["reset"]);
    assert.deepEqual(parsed.filters.exclude, []);
    assert.deepEqual(parsed.filters.actors, []);
    assert.deepEqual(parsed.filters.text, ["-", "author:", "after:soon"]);

    const onlyDash = parseRescueSearchQuery("-");
    assert.equal(onlyDash.active, true);
    assert.deepEqual(onlyDash.filters.text, ["-"]);
  });

  test("handles quotes, empty tokens, operator case, trimming, and per-filter activation", () => {
    const emptyQuoted = parseRescueSearchQuery('"" -""');
    assert.equal(emptyQuoted.active, false);
    assert.deepEqual(emptyQuoted.filters.text, []);
    assert.deepEqual(emptyQuoted.filters.exclude, []);

    assert.deepEqual(parseRescueSearchQuery('"foo foo"').filters.text, ["foo foo"]);
    assert.deepEqual(parseRescueSearchQuery('"foo').filters.text, ['"foo']);
    assert.deepEqual(parseRescueSearchQuery('foo"').filters.text, ['foo"']);
    assert.deepEqual(parseRescueSearchQuery('-"Two Words"').filters.exclude, ["two words"]);

    const operators = parseRescueSearchQuery('KIND:reset ref:reset actor:" Alice "');
    assert.deepEqual(operators.filters.kinds, ["reset"]);
    assert.deepEqual(operators.filters.actors, ["Alice"]);
    assert.deepEqual(operators.filters.text, ["ref:reset"]);

    assert.equal(parseRescueSearchQuery("-wip").active, true);
    assert.equal(parseRescueSearchQuery("actor:alice").active, true);
    assert.equal(parseRescueSearchQuery("kind:reset").active, true);
    assert.equal(parseRescueSearchQuery("fix").active, true);
  });
});

describe("matchesReflogSearch", () => {
  test("matches everything with empty filters", () => {
    assert.equal(
      matchesReflogSearch(entry(), { text: [], exclude: [], actors: [], kinds: [] }),
      true,
    );
  });

  test("matches text against hash, ref, action, subject, and actor", () => {
    const empty = { exclude: [], actors: [], kinds: [] };
    assert.equal(matchesReflogSearch(entry(), { ...empty, text: ["aaaaaaa"] }), true);
    assert.equal(matchesReflogSearch(entry(), { ...empty, text: ["head"] }), true);
    assert.equal(matchesReflogSearch(entry(), { ...empty, text: ["add", "parser"] }), true);
    assert.equal(matchesReflogSearch(entry(), { ...empty, text: ["alice"] }), true);
    assert.equal(matchesReflogSearch(entry(), { ...empty, text: ["missing"] }), false);
    assert.equal(matchesReflogSearch(entry(), { ...empty, text: ["add", "missing"] }), false);
  });

  test("filters by kind, actor, and exclusion", () => {
    const reset = entry({ kind: "reset", actor: "Bob", action: "reset: moving to HEAD~1" });
    const base = { text: [], exclude: [], actors: [], kinds: [] };
    assert.equal(matchesReflogSearch(entry(), { ...base, kinds: ["reset"] }), false);
    assert.equal(matchesReflogSearch(reset, { ...base, kinds: ["reset"] }), true);
    assert.equal(matchesReflogSearch(reset, { ...base, actors: ["bob"] }), true);
    assert.equal(matchesReflogSearch(reset, { ...base, actors: ["bob", "zoe"] }), true);
    assert.equal(matchesReflogSearch(reset, { ...base, actors: ["alice", "bob"] }), true);
    assert.equal(matchesReflogSearch(reset, { ...base, actors: ["alice"] }), false);
    assert.equal(matchesReflogSearch(reset, { ...base, exclude: ["head~1"] }), false);
    assert.equal(matchesReflogSearch(reset, { ...base, exclude: ["HEAD~1"] }), false);
    assert.equal(matchesReflogSearch(reset, { ...base, exclude: [""] }), true);
    assert.equal(matchesReflogSearch(reset, { ...base, exclude: ["unrelated"] }), true);
    assert.equal(matchesReflogSearch(reset, { ...base, actors: [""] }), true);
  });

  test("exposes every reflog kind", () => {
    assert.deepEqual([...REFLOG_KINDS].sort(), [
      "branch",
      "checkout",
      "commit",
      "merge",
      "other",
      "pull",
      "rebase",
      "reset",
    ]);
  });
});

describe("orphan rescue search", () => {
  test("matches text and author, excludes terms, and ignores kinds", () => {
    const empty = { text: [], exclude: [], actors: [], kinds: [] };
    assert.equal(matchesRescueSearch(commit(), { ...empty, text: ["bbbbbbb"] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, text: ["lost", "feature"] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, text: ["bob"] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, text: ["alice"] }), false);
    assert.equal(matchesRescueSearch(commit(), { ...empty, actors: ["bob"] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, actors: ["bob", "zoe"] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, actors: ["alice", "bob"] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, actors: ["alice"] }), false);
    assert.equal(matchesRescueSearch(commit(), { ...empty, exclude: ["lost"] }), false);
    assert.equal(matchesRescueSearch(commit(), { ...empty, exclude: ["LOST"] }), false);
    assert.equal(matchesRescueSearch(commit(), { ...empty, exclude: [""] }), true);
    assert.equal(matchesRescueSearch(commit(), { ...empty, actors: [""] }), true);
    assert.equal(
      matchesRescueSearch(commit(), { ...empty, kinds: ["reset"] }),
      true,
    );
  });

  test("filters commits preserving order", () => {
    const commits = [
      commit({ fullHash: "1".repeat(40), subject: "Keep me", author: "Alice" }),
      commit({ fullHash: "2".repeat(40), subject: "Drop me", author: "Bob" }),
    ];
    const parsed = parseRescueSearchQuery("keep");
    const filtered = filterRescueCommits(commits, parsed.filters);
    assert.deepEqual(
      filtered.map((item) => item.fullHash),
      ["1".repeat(40)],
    );
    assert.deepEqual(filterRescueCommits(commits, parseRescueSearchQuery("zzz").filters), []);
  });
});

describe("setSearchKindToken", () => {
  test("adds, replaces, and removes kind tokens", () => {
    assert.equal(setSearchKindToken("", "reset"), "kind:reset");
    assert.equal(setSearchKindToken("fix", "reset"), "fix kind:reset");
    assert.equal(setSearchKindToken("fix kind:commit actor:alice", "rebase"), "fix actor:alice kind:rebase");
    assert.equal(setSearchKindToken("fix kind:rebase actor:alice", null), "fix actor:alice");
    assert.equal(setSearchKindToken("KIND:reset", "commit"), "kind:commit");
  });
});
