import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { GitCommit, GitCommitSearchFilters } from "../shared/git-tree";
import {
  buildCommitSearchIndex,
  buildHistoryGroups,
  commitSearchText,
  commitSearchTokens,
  dayKey,
  filterBranches,
  highlightSegments,
  matchCommitFilters,
} from "../client/git-tree-filters";

function commit(id: string, overrides: Partial<GitCommit> = {}): GitCommit {
  return {
    hash: id.slice(0, 7),
    fullHash: id,
    parents: [],
    author: "Alice Dev",
    date: "2 hours ago",
    timestamp: 1_700_000_000,
    refs: [],
    subject: "Subject",
    body: "",
    ...overrides,
  };
}

function filters(overrides: Partial<GitCommitSearchFilters> = {}): GitCommitSearchFilters {
  return {
    text: [],
    exclude: [],
    authors: [],
    paths: [],
    branches: [],
    after: null,
    before: null,
    merge: "any",
    ...overrides,
  };
}

describe("filterBranches", () => {
  const branches = [
    { name: "main", current: true, hash: "aaa", upstream: null, subject: "Init" },
    { name: "feature/login", current: false, hash: "bbb", upstream: "origin/feature/login", subject: "Login" },
    { name: "fix/bug", current: false, hash: "ccc", upstream: "origin/main", subject: "Fix" },
  ];

  test("returns all branches for empty or whitespace queries", () => {
    assert.equal(filterBranches(branches, ""), branches);
    assert.equal(filterBranches(branches, "   "), branches);
  });

  test("matches branch names case-insensitively by substring", () => {
    assert.deepEqual(
      filterBranches(branches, " LOGIN ").map((branch) => branch.name),
      ["feature/login"],
    );
  });

  test("matches upstream names", () => {
    assert.deepEqual(
      filterBranches(branches, "origin/MAIN").map((branch) => branch.name),
      ["fix/bug"],
    );
  });

  test("matches mixed-case branch names without an upstream", () => {
    const branch = {
      name: "Feature/Login",
      current: false,
      hash: "ddd",
      upstream: null,
      subject: "Login",
    };
    assert.deepEqual(filterBranches([branch], " login "), [branch]);
  });

  test("does not match the commit subject or null upstream", () => {
    assert.deepEqual(filterBranches(branches, "init"), []);
    assert.deepEqual(filterBranches(branches, "null"), []);
  });
});

describe("commit search helpers", () => {
  test("tokenizes queries into lowercase terms", () => {
    assert.deepEqual(commitSearchTokens("  Fix   LOGIN bug "), ["fix", "login", "bug"]);
    assert.deepEqual(commitSearchTokens("   "), []);
    assert.deepEqual(commitSearchTokens(""), []);
  });

  test("builds lowercase haystacks from all searchable commit fields", () => {
    const entry = commit("a".repeat(40), {
      hash: "aaaaaaa",
      subject: "Fix Login",
      body: "Handles RETRY",
      author: "Alice Dev",
      refs: ["HEAD -> main", "tag: v1.0"],
    });
    const text = commitSearchText(entry);
    for (const expected of ["aaaaaaa", "a".repeat(40), "fix login", "handles retry", "head -> main", "tag: v1.0"]) {
      assert.ok(text.includes(expected), `expected haystack to include ${expected}`);
    }
    assert.ok(!text.includes("alice dev"), "author should only be searchable with author:");
    assert.equal(text, text.toLowerCase());
  });

  test("indexes commits by full hash", () => {
    const first = commit("a".repeat(40), { subject: "First" });
    const second = commit("b".repeat(40), { subject: "Second" });
    const index = buildCommitSearchIndex([first, second]);

    assert.equal(index.size, 2);
    assert.ok(index.get(first.fullHash)?.includes("first"));
    assert.ok(index.get(second.fullHash)?.includes("second"));
  });

  test("matches text, excludes, authors, merge state, and dates", () => {
    const first = commit("a".repeat(40), {
      subject: "Fix login bug",
      body: "Retries on failure",
      author: "Alice Dev",
      refs: ["tag: v1.0"],
      timestamp: 1_700_000_000,
      parents: ["p1"],
    });
    const merge = commit("b".repeat(40), {
      subject: "Merge logout",
      author: "Bob Dev",
      timestamp: 1_700_150_000,
      parents: ["p1", "p2"],
    });
    const root = commit("c".repeat(40), {
      subject: "Initial",
      author: "Carol Dev",
      timestamp: 1_600_000_000,
      parents: [],
    });
    const commits = [first, merge, root];
    const index = buildCommitSearchIndex(commits);
    const now = 1_700_200_000;

    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ text: ["fix", "bug"] }), now)],
      [first.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ text: ["alice"] }), now)],
      [],
      "free text should not match the author",
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ text: ["retries"] }), now)],
      [first.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ text: ["bug"], exclude: ["logout"] }), now)],
      [first.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ authors: ["bob"] }), now)],
      [merge.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ merge: "only" }), now)],
      [merge.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ merge: "exclude" }), now)],
      [first.fullHash, root.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ after: "2023-11-14", before: "2023-11-14" }), now)],
      [first.fullHash],
    );
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ after: "24h" }), now)],
      [merge.fullHash],
    );
    assert.deepEqual([...matchCommitFilters(commits, index, filters(), now)], []);
    assert.deepEqual(
      [...matchCommitFilters(commits, index, filters({ text: ["missing"] }), now)],
      [],
    );
  });

  test("ignores paths and branches in client-side graph matching", () => {
    const entry = commit("a".repeat(40), { subject: "Fix login" });
    const index = buildCommitSearchIndex([entry]);
    assert.deepEqual(
      [...matchCommitFilters([entry], index, filters({ text: ["fix"], paths: ["only"] }), 0)],
      [entry.fullHash],
    );
  });
});

describe("history grouping and highlighting", () => {
  test("computes local day keys with zero padding", () => {
    const date = new Date(2024, 0, 5, 12, 30, 0);
    assert.equal(dayKey(Math.floor(date.getTime() / 1000)), "2024-01-05");
    const later = new Date(2024, 10, 15, 12, 30, 0);
    assert.equal(dayKey(Math.floor(later.getTime() / 1000)), "2024-11-15");
  });

  test("groups consecutive commits by day and author", () => {
    const dayOne = Math.floor(new Date(2024, 0, 5, 12).getTime() / 1000);
    const dayTwo = Math.floor(new Date(2024, 0, 6, 12).getTime() / 1000);
    const commits = [
      commit("a".repeat(40), { author: "Alice", timestamp: dayOne, subject: "A1" }),
      commit("b".repeat(40), { author: "Bob", timestamp: dayOne, subject: "B1" }),
      commit("c".repeat(40), { author: "Alice", timestamp: dayOne, subject: "A2" }),
      commit("d".repeat(40), { author: "Alice", timestamp: dayTwo, subject: "A3" }),
      commit("e".repeat(40), { author: "Bob", timestamp: dayTwo, subject: "B2" }),
    ];
    const byDay = buildHistoryGroups(commits, "day");
    assert.deepEqual(
      byDay.map((group) => [group.key, group.commits.map((entry) => entry.subject)]),
      [
        ["2024-01-05", ["A1", "B1", "A2"]],
        ["2024-01-06", ["A3", "B2"]],
      ],
    );
    const byAuthor = buildHistoryGroups(
      [
        commit("1".repeat(40), { author: "Alice", subject: "A1" }),
        commit("2".repeat(40), { author: "Alice", subject: "A2" }),
        commit("3".repeat(40), { author: "Bob", subject: "B1" }),
        commit("4".repeat(40), { author: "Alice", subject: "A3" }),
      ],
      "author",
    );
    assert.deepEqual(
      byAuthor.map((group) => [group.key, group.commits.map((entry) => entry.subject)]),
      [
        ["Alice", ["A1", "A2"]],
        ["Bob", ["B1"]],
        ["Alice", ["A3"]],
      ],
    );
  });

  test("highlights matching tokens case-insensitively, longest first", () => {
    assert.deepEqual(highlightSegments("", ["fix"]), []);
    assert.deepEqual(highlightSegments("Fix login bug", []), [{ text: "Fix login bug", matched: false }]);
    assert.deepEqual(highlightSegments("Fix login bug", ["", "  "]), [{ text: "Fix login bug", matched: false }]);
    assert.deepEqual(highlightSegments("Fix login bug", ["login", "fix"]), [
      { text: "Fix", matched: true },
      { text: " ", matched: false },
      { text: "login", matched: true },
      { text: " bug", matched: false },
    ]);
    assert.deepEqual(highlightSegments("aaaa", ["aa", "aaa"]), [
      { text: "aaa", matched: true },
      { text: "a", matched: false },
    ]);
    assert.deepEqual(highlightSegments("no match", ["xyz"]), [
      { text: "no match", matched: false },
    ]);
  });
});
