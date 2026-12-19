import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, test } from "vitest";
import type { GitCommitSearchFilters } from "../shared/git-tree";
import {
  buildCommitSearchPathspecs,
  loadGitCommits,
  loadGitTree,
  searchGitCommits,
} from "../server/git";

const tempDirs: string[] = [];
let timestamp = Date.UTC(2024, 0, 1, 0, 0, 0) / 1000;

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "git-tree-search-test-"));
  tempDirs.push(dir);
  return dir;
}

function nextTimestamp(): number {
  timestamp += 60;
  return timestamp;
}

type GitOptions = { author?: string; date?: number };

function git(dir: string, args: string[], options: GitOptions = {}): string {
  const author = options.author ?? "Test Author";
  const email = `${author.replace(/\s+/g, ".").toLowerCase()}@example.com`;
  const date = options.date ?? nextTimestamp();
  return execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      HOME: dir,
      LC_ALL: "C",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: author,
      GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_NAME: author,
      GIT_COMMITTER_EMAIL: email,
      GIT_AUTHOR_DATE: `${date} +0000`,
      GIT_COMMITTER_DATE: `${date} +0000`,
    },
  });
}

function createRepo(): string {
  const dir = makeTempDir();
  git(dir, ["init", "-b", "main"]);
  return dir;
}

function commitFile(
  dir: string,
  path: string,
  content: string,
  message: string,
  options: GitOptions = {},
): string {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
  git(dir, ["add", path]);
  git(dir, ["commit", "-m", message], options);
  return git(dir, ["rev-parse", "HEAD"]).trim();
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

describe("buildCommitSearchPathspecs", () => {
  test("builds case-insensitive glob pathspecs and escapes metacharacters", () => {
    assert.deepEqual(buildCommitSearchPathspecs([" client/ ", "", "auth.ts"]), [
      ":(icase)*client/*",
      ":(icase)*auth.ts*",
    ]);
    assert.deepEqual(buildCommitSearchPathspecs(["a*b?[c]\\d"]), [
      ":(icase)*a\\*b\\?\\[c\\]\\\\d*",
    ]);
  });
});

describe("searchGitCommits filters", () => {
  async function setupRepo() {
    const dir = createRepo();
    const c1 = commitFile(dir, "src/auth/login.ts", "one\n", "Fix login flow", {
      author: "Alice Dev",
    });
    const c2 = commitFile(dir, "README.md", "docs\n", "Document setup", {
      author: "Bob Dev",
    });
    git(dir, ["checkout", "-b", "feature", c1]);
    const c3 = commitFile(dir, "src/auth/logout.ts", "two\n", "Fix logout flow", {
      author: "Alice Dev",
    });
    git(dir, ["checkout", "main"]);
    const c4 = commitFile(dir, "notes.txt", "notes\n", "Add notes", { author: "Carol Dev" });
    return { dir, c1, c2, c3, c4 };
  }

  test("filters by changed path case-insensitively and works with multiple paths", async () => {
    const { dir, c1, c2, c3, c4 } = await setupRepo();

    const auth = await searchGitCommits({
      directory: dir,
      filters: filters({ paths: ["AUTH/"] }),
    });
    assert.equal(auth.error, null);
    assert.deepEqual(
      auth.commits.map((entry) => entry.fullHash).sort(),
      [c1, c3].sort(),
    );

    const docs = await searchGitCommits({
      directory: dir,
      filters: filters({ paths: ["README.md"] }),
    });
    assert.deepEqual(docs.commits.map((entry) => entry.fullHash), [c2]);

    const both = await searchGitCommits({
      directory: dir,
      filters: filters({ paths: ["README.md", "notes.txt"] }),
    });
    assert.deepEqual(
      both.commits.map((entry) => entry.fullHash).sort(),
      [c2, c4].sort(),
    );

    const missing = await searchGitCommits({
      directory: dir,
      filters: filters({ paths: ["does-not-exist"] }),
    });
    assert.deepEqual(missing.commits, []);
    assert.equal(missing.error, null);
  });

  test("filters by authors, excluded terms, merge state, and branches", async () => {
    const dir = createRepo();
    const c1 = commitFile(dir, "a.txt", "a\n", "Base commit", { author: "Alice Dev" });
    git(dir, ["checkout", "-b", "feature"]);
    const c2 = commitFile(dir, "b.txt", "b\n", "Feature work WIP", { author: "Bob Dev" });
    git(dir, ["checkout", "main"]);
    const c3 = commitFile(dir, "c.txt", "c\n", "Main work", { author: "Alice Dev" });

    const mainOnly = await searchGitCommits({
      directory: dir,
      filters: filters({ branches: ["main"] }),
    });
    assert.ok(mainOnly.commits.some((entry) => entry.fullHash === c1));
    assert.ok(mainOnly.commits.some((entry) => entry.fullHash === c3));
    assert.ok(!mainOnly.commits.some((entry) => entry.fullHash === c2));

    const featureOnly = await searchGitCommits({
      directory: dir,
      filters: filters({ branches: ["feature"] }),
    });
    assert.deepEqual(
      new Set(featureOnly.commits.map((entry) => entry.fullHash)),
      new Set([c1, c2]),
    );

    const unknownBranch = await searchGitCommits({
      directory: dir,
      filters: filters({ branches: ["missing"] }),
    });
    assert.deepEqual(unknownBranch.commits, []);
    assert.equal(unknownBranch.hasMore, false);
    assert.equal(unknownBranch.error, null);

    git(dir, ["merge", "--no-ff", "feature", "-m", "Merge feature"]);
    const mergeHash = git(dir, ["rev-parse", "HEAD"]).trim();

    const byAuthor = await searchGitCommits({
      directory: dir,
      filters: filters({ authors: ["ALICE", "bob"] }),
    });
    assert.deepEqual(
      new Set(byAuthor.commits.map((entry) => entry.fullHash)),
      new Set([c1, c2, c3]),
    );

    const excluded = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["work"], exclude: ["wip"] }),
    });
    assert.deepEqual(excluded.commits.map((entry) => entry.fullHash), [c3]);

    const mergesOnly = await searchGitCommits({
      directory: dir,
      filters: filters({ merge: "only" }),
    });
    assert.deepEqual(mergesOnly.commits.map((entry) => entry.fullHash), [mergeHash]);

    const noMerges = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["work"], merge: "exclude" }),
    });
    assert.deepEqual(
      noMerges.commits.map((entry) => entry.fullHash).sort(),
      [c2, c3].sort(),
    );
  });

  test("filters by absolute dates and relative durations", async () => {
    const dir = createRepo();
    const oldDate = Date.UTC(2020, 0, 15, 12, 0, 0) / 1000;
    const recentDate = Math.floor(Date.now() / 1000) - 3600;
    const oldHash = commitFile(dir, "old.txt", "old\n", "Old work", { date: oldDate });
    const recentHash = commitFile(dir, "new.txt", "new\n", "Recent work", {
      date: recentDate,
    });

    const absolute = await searchGitCommits({
      directory: dir,
      filters: filters({ after: "2020-01-15", before: "2020-01-15" }),
    });
    assert.deepEqual(absolute.commits.map((entry) => entry.fullHash), [oldHash]);

    const beforeOnly = await searchGitCommits({
      directory: dir,
      filters: filters({ before: "2020-01-16" }),
    });
    assert.deepEqual(beforeOnly.commits.map((entry) => entry.fullHash), [oldHash]);

    const recent = await searchGitCommits({
      directory: dir,
      filters: filters({ after: "24h" }),
    });
    assert.deepEqual(recent.commits.map((entry) => entry.fullHash), [recentHash]);

    const invalidBound = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["work"], after: "not-a-date", before: "nope" }),
    });
    assert.equal(invalidBound.commits.length, 2);
  });

  test("ranks hash and subject matches above body matches and paginates with offset", async () => {
    const dir = createRepo();
    commitFile(dir, "a.txt", "a\n", "Body first", {
      date: Date.UTC(2024, 0, 3) / 1000,
    });
    git(dir, ["commit", "--amend", "-m", "Body first\n\nneedle inside body"], {
      date: Date.UTC(2024, 0, 3) / 1000,
    });
    const bodyHash = git(dir, ["rev-parse", "HEAD"]).trim();
    const subjectMatch = commitFile(dir, "b.txt", "b\n", "Needle in subject", {
      date: Date.UTC(2024, 0, 2) / 1000,
    });
    const authorMatch = commitFile(dir, "c.txt", "c\n", "Other work", {
      author: "Needle Dev",
      date: Date.UTC(2024, 0, 1) / 1000,
    });

    const ranked = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["needle"] }),
    });
    assert.deepEqual(
      ranked.commits.map((entry) => entry.fullHash),
      [subjectMatch, bodyHash],
    );

    const byAuthor = await searchGitCommits({
      directory: dir,
      filters: filters({ authors: ["needle"] }),
    });
    assert.deepEqual(byAuthor.commits.map((entry) => entry.fullHash), [authorMatch]);

    const hashSearch = await searchGitCommits({
      directory: dir,
      filters: filters({ text: [bodyHash.slice(0, 8)] }),
    });
    assert.equal(hashSearch.commits[0]?.fullHash, bodyHash);

    const first = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["needle"] }),
      limit: 1,
      offset: 0,
    });
    assert.equal(first.commits.length, 1);
    assert.equal(first.commits[0]?.fullHash, subjectMatch);
    assert.equal(first.hasMore, true);
    assert.equal(first.nextOffset, 1);

    const second = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["needle"] }),
      limit: 1,
      offset: 1,
    });
    assert.equal(second.commits[0]?.fullHash, bodyHash);
    assert.equal(second.hasMore, false);
    assert.equal(second.nextOffset, 2);

    const third = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["needle"] }),
      limit: 5,
      offset: 2,
    });
    assert.deepEqual(third.commits, []);
    assert.equal(third.hasMore, false);
    assert.equal(third.nextOffset, 2);

    const beyond = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["needle"] }),
      limit: 5,
      offset: 10,
    });
    assert.deepEqual(beyond.commits, []);
    assert.equal(beyond.hasMore, false);
    assert.equal(beyond.nextOffset, 10);

    const clamped = await searchGitCommits({
      directory: dir,
      filters: filters({ text: ["needle"] }),
      limit: 0,
      offset: -5,
    });
    assert.equal(clamped.commits.length, 1);
    assert.equal(clamped.commits[0]?.fullHash, subjectMatch);
  });

  test("handles empty filters and branch fallback through branch input", async () => {
    const { dir, c3 } = await setupRepo();
    const empty = await searchGitCommits({ directory: dir, filters: filters() });
    assert.deepEqual(empty.commits, []);
    assert.equal(empty.error, null);
    assert.equal(empty.nextOffset, 0);

    const scoped = await searchGitCommits({
      directory: dir,
      branch: "feature",
      filters: filters({ text: ["logout"] }),
    });
    assert.deepEqual(scoped.commits.map((entry) => entry.fullHash), [c3]);
  });
});

describe("history view options", () => {
  test("returns user name from git config", async () => {
    const dir = createRepo();
    git(dir, ["config", "user.name", ""]);
    const empty = await loadGitTree({ directory: dir });
    assert.equal(empty.userName, null);
    git(dir, ["config", "user.name", "Config Owner"]);
    const tree = await loadGitTree({ directory: dir });
    assert.equal(tree.userName, "Config Owner");
  });

  test("supports day order, noMerges, and firstParent", async () => {
    const dir = createRepo();
    const t1 = Date.UTC(2024, 0, 1, 12) / 1000;
    const t2 = Date.UTC(2024, 0, 2, 12) / 1000;
    const t3 = Date.UTC(2024, 0, 3, 12) / 1000;
    const base = commitFile(dir, "a.txt", "a\n", "Base", { date: t1 });
    git(dir, ["checkout", "-b", "feature"]);
    const feature = commitFile(dir, "b.txt", "b\n", "Feature", { date: t2 });
    git(dir, ["checkout", "main"]);
    const mainCommit = commitFile(dir, "c.txt", "c\n", "Main", { date: t3 });
    git(
      dir,
      ["merge", "--no-ff", "feature", "-m", "Merge feature"],
      { date: t3 + 60 },
    );
    const mergeHash = git(dir, ["rev-parse", "HEAD"]).trim();

    const newest = await loadGitCommits({ directory: dir, order: "newest", limit: 20 });
    assert.equal(newest.commits[0]?.fullHash, mergeHash);

    const day = await loadGitCommits({ directory: dir, order: "day", limit: 20 });
    assert.deepEqual(
      day.commits.map((entry) => entry.fullHash),
      [mergeHash, mainCommit, feature, base],
    );
    assert.ok(day.commits.every((entry, index) => index === 0 || entry.timestamp <= (day.commits[index - 1]?.timestamp ?? 0)));

    const noMerges = await loadGitCommits({
      directory: dir,
      order: "day",
      noMerges: true,
      limit: 20,
    });
    assert.ok(!noMerges.commits.some((entry) => entry.fullHash === mergeHash));
    assert.equal(noMerges.commits.length, 3);

    const firstParent = await loadGitCommits({
      directory: dir,
      branch: "main",
      order: "day",
      firstParent: true,
      limit: 20,
    });
    assert.deepEqual(
      firstParent.commits.map((entry) => entry.fullHash),
      [mergeHash, mainCommit, base],
    );

    const newestNoMerges = await loadGitCommits({
      directory: dir,
      order: "newest",
      noMerges: true,
      limit: 20,
    });
    assert.ok(!newestNoMerges.commits.some((entry) => entry.fullHash === mergeHash));

    const newestFirstParent = await loadGitCommits({
      directory: dir,
      branch: "main",
      order: "newest",
      firstParent: true,
      limit: 20,
    });
    assert.ok(!newestFirstParent.commits.some((entry) => entry.fullHash === feature));
  });
});
