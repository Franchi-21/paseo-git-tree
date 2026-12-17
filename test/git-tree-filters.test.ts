import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { GitCommit } from "../shared/git-tree";
import {
  buildCommitSearchIndex,
  commitSearchText,
  commitSearchTokens,
  filterBranches,
  limitSearchResults,
  matchCommitHashes,
} from "../client/git-tree-filters";
import { MAX_VISIBLE_SEARCH_RESULTS } from "../client/git-tree-helpers";

function commit(id: string, overrides: Partial<GitCommit> = {}): GitCommit {
  return {
    hash: id.slice(0, 7),
    fullHash: id,
    parents: [],
    author: "Alice Dev",
    date: "2 hours ago",
    refs: [],
    subject: "Subject",
    body: "",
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
    for (const expected of ["aaaaaaa", "a".repeat(40), "fix login", "handles retry", "alice dev", "head -> main", "tag: v1.0"]) {
      assert.ok(text.includes(expected), `expected haystack to include ${expected}`);
    }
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

  test("matches all tokens across commit fields and refs", () => {
    const first = commit("a".repeat(40), {
      subject: "Fix login bug",
      body: "Retries on failure",
      author: "Alice Dev",
      refs: ["tag: v1.0"],
    });
    const second = commit("b".repeat(40), {
      subject: "Add logout",
      author: "Bob Dev",
    });
    const commits = [first, second];
    const index = buildCommitSearchIndex(commits);

    assert.deepEqual([...matchCommitHashes(commits, index, ["fix", "bug"])], [first.fullHash]);
    assert.deepEqual([...matchCommitHashes(commits, index, ["alice", "retries"])], [first.fullHash]);
    assert.deepEqual([...matchCommitHashes(commits, index, ["v1.0"])], [first.fullHash]);
    assert.deepEqual(matchCommitHashes(commits, index, []), new Set());
    assert.deepEqual(matchCommitHashes(commits, index, ["missing"]), new Set());
  });

  test("limits visible search results and preserves order", () => {
    const results = Array.from({ length: MAX_VISIBLE_SEARCH_RESULTS + 10 }, (_, index) => index);
    const limited = limitSearchResults(results);

    assert.equal(limited.length, MAX_VISIBLE_SEARCH_RESULTS);
    assert.equal(limited[0], 0);
    assert.equal(limited[limited.length - 1], MAX_VISIBLE_SEARCH_RESULTS - 1);
    assert.deepEqual(limitSearchResults([1, 2, 3]), [1, 2, 3]);
    assert.deepEqual(limitSearchResults([1, 2, 3], 2), [1, 2]);
  });
});
