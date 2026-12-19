import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, test } from "vitest";
import type { GitReflogSearchFilters } from "../shared/git-tree";
import {
  classifyReflogAction,
  loadGitReflog,
  loadGitRescue,
  parseReflogOutput,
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
  const dir = mkdtempSync(join(tmpdir(), "git-tree-rescue-test-"));
  tempDirs.push(dir);
  return dir;
}

function nextTimestamp(): number {
  timestamp += 60;
  return timestamp;
}

type GitOptions = {
  author?: string;
  date?: number;
};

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

function commit(dir: string, message: string, options: GitOptions = {}): string {
  git(dir, ["commit", "--allow-empty", "-m", message], options);
  return git(dir, ["rev-parse", "HEAD"]).trim();
}

function danglingCommit(dir: string, message: string, options: GitOptions = {}): string {
  const tree = git(dir, ["rev-parse", "HEAD^{tree}"]).trim();
  return git(dir, ["commit-tree", tree, "-m", message], options).trim();
}

function repoSnapshot(dir: string): Record<string, string> {
  return {
    head: git(dir, ["rev-parse", "HEAD"]).trim(),
    status: git(dir, ["status", "--porcelain=v1"]),
    branches: git(dir, ["for-each-ref", "--format=%(refname) %(objectname)", "refs/heads"]),
    refs: git(dir, ["for-each-ref", "--format=%(refname) %(objectname)"]),
  };
}

describe("classifyReflogAction", () => {
  test("maps git reflog action prefixes to kinds", () => {
    assert.equal(classifyReflogAction("commit: Add parser"), "commit");
    assert.equal(classifyReflogAction("commit (amend): Fix typo"), "commit");
    assert.equal(classifyReflogAction("commit (initial): Init"), "commit");
    assert.equal(classifyReflogAction("checkout: moving from main to feature"), "checkout");
    assert.equal(classifyReflogAction("reset: moving to HEAD~1"), "reset");
    assert.equal(classifyReflogAction("rebase (finish): returning to refs/heads/feature"), "rebase");
    assert.equal(classifyReflogAction("rebase (pick): Add file"), "rebase");
    assert.equal(classifyReflogAction("merge feature: Fast-forward"), "merge");
    assert.equal(classifyReflogAction("pull: Fast-forward"), "pull");
    assert.equal(classifyReflogAction("branch: Created from HEAD"), "branch");
    assert.equal(classifyReflogAction("clone: from https://example.com/repo.git"), "other");
    assert.equal(classifyReflogAction("update by push"), "other");
    assert.equal(classifyReflogAction("checkout-ish without colon"), "other");
    assert.equal(classifyReflogAction("commitment: not a commit"), "other");
    assert.equal(classifyReflogAction("x checkout: in the middle"), "other");
    assert.equal(classifyReflogAction("x reset: in the middle"), "other");
    assert.equal(classifyReflogAction("x rebase (finish)"), "other");
    assert.equal(classifyReflogAction("x merge main"), "other");
    assert.equal(classifyReflogAction("x pull"), "other");
    assert.equal(classifyReflogAction("x branch: created"), "other");
  });
});

describe("parseReflogOutput", () => {
  test("parses records, keeps only HEAD and local branches, and classifies actions", () => {
    const hashA = "a".repeat(40);
    const hashB = "b".repeat(40);
    const hashC = "c".repeat(40);
    const raw = [
      `${hashA}\x1faaaaaaa\x1fHEAD@{1700000002}\x1fcommit: Add parser\x1fAdd parser\x1fAlice`,
      `${hashB}\x1fbbbbbbb\x1frefs/heads/feature/one@{1700000001}\x1fcheckout: moving from main to feature\x1fTarget subject\x1fBob`,
      `${hashC}\x1fccccccc\x1frefs/remotes/origin/main@{1700000003}\x1fupdate by push\x1fRemote subject\x1fAlice`,
      `${hashC}\x1fccccccc\x1frefs/stash@{1700000004}\x1fOn main: stash\x1fStash subject\x1fAlice`,
      "not a reflog record",
      `${hashA}\x1faaaaaaa\x1fHEAD@{not-a-number}\x1fcommit: nope\x1fNope\x1fAlice`,
      `${hashA}\x1faaaaaaa\x1fHEAD@{1700000005}trailing\x1fcommit: nope\x1fNope\x1fAlice`,
      `\x1fmissinghash\x1fHEAD@{1700000005}\x1fcommit: nope\x1fNope\x1fAlice`,
      `${hashA}\x1faaaaaaa\x1frefs/tags/v1@{1700000006}\x1ftag: v1\x1fTag\x1fAlice`,
    ].join("\x00");

    const entries = parseReflogOutput(raw);
    assert.equal(entries.length, 2);
    assert.deepEqual(entries[0], {
      fullHash: hashA,
      hash: "aaaaaaa",
      ref: "HEAD",
      fullRef: "HEAD",
      action: "commit: Add parser",
      kind: "commit",
      subject: "Add parser",
      actor: "Alice",
      timestamp: 1700000002,
    });
    assert.deepEqual(entries[1], {
      fullHash: hashB,
      hash: "bbbbbbb",
      ref: "feature/one",
      fullRef: "refs/heads/feature/one",
      action: "checkout: moving from main to feature",
      kind: "checkout",
      subject: "Target subject",
      actor: "Bob",
      timestamp: 1700000001,
    });
  });
});

describe("loadGitReflog", () => {
  test("lists HEAD and local branch entries newest first and excludes remote refs", async () => {
    const dir = createRepo();
    const firstHash = commit(dir, "Initial work");
    git(dir, ["checkout", "-b", "feature"]);
    commit(dir, "Feature work");
    git(dir, ["checkout", "main"]);
    commit(dir, "Second work");
    git(dir, ["update-ref", "--create-reflog", "refs/remotes/origin/main", firstHash]);

    const result = await loadGitReflog({ directory: dir });
    assert.equal(result.error, null);
    assert.equal(result.hasMore, false);
    assert.equal(result.nextOffset, result.entries.length);
    assert.ok(result.entries.length > 0);
    assert.ok(
      result.entries.every(
        (entry) => entry.fullRef === "HEAD" || entry.fullRef.startsWith("refs/heads/"),
      ),
    );
    for (let index = 1; index < result.entries.length; index += 1) {
      assert.ok(
        (result.entries[index - 1]?.timestamp ?? 0) >= (result.entries[index]?.timestamp ?? 0),
      );
    }

    const refs = new Set(result.entries.map((entry) => entry.ref));
    assert.ok(refs.has("HEAD"));
    assert.ok(refs.has("main"));
    assert.ok(refs.has("feature"));

    const featureCommit = result.entries.find(
      (entry) => entry.ref === "HEAD" && entry.action === "commit: Feature work",
    );
    assert.ok(featureCommit);
    assert.equal(featureCommit.kind, "commit");
    assert.equal(featureCommit.subject, "Feature work");
    assert.equal(featureCommit.actor, "Test Author");
    assert.ok(featureCommit.fullHash.length >= 40);

    const checkoutEntry = result.entries.find(
      (entry) => entry.kind === "checkout" && entry.action.includes("moving from feature to main"),
    );
    assert.ok(checkoutEntry);
    assert.equal(checkoutEntry.ref, "HEAD");
    assert.equal(checkoutEntry.subject, "Initial work");
  });

  test("reports reset entries for HEAD and the branch reflog", async () => {
    const dir = createRepo();
    const firstHash = commit(dir, "First work");
    commit(dir, "Second work");
    git(dir, ["reset", "--hard", "HEAD~1"]);

    const result = await loadGitReflog({ directory: dir });
    const headReset = result.entries.find(
      (entry) => entry.ref === "HEAD" && entry.kind === "reset",
    );
    assert.ok(headReset);
    assert.equal(headReset.fullHash, firstHash);
    assert.match(headReset.action, /^reset: moving to/);
    const branchReset = result.entries.find(
      (entry) => entry.ref === "main" && entry.kind === "reset",
    );
    assert.ok(branchReset);
    assert.equal(branchReset.fullHash, firstHash);
  });

  test("filters entries by short ref and full ref", async () => {
    const dir = createRepo();
    commit(dir, "Initial work");
    git(dir, ["checkout", "-b", "feature"]);
    commit(dir, "Feature work");

    const headOnly = await loadGitReflog({ directory: dir, ref: "HEAD" });
    assert.ok(headOnly.entries.length > 0);
    assert.ok(headOnly.entries.every((entry) => entry.ref === "HEAD"));

    const byBranch = await loadGitReflog({ directory: dir, ref: "feature" });
    assert.ok(byBranch.entries.length > 0);
    assert.ok(byBranch.entries.every((entry) => entry.ref === "feature"));

    const byFullRef = await loadGitReflog({ directory: dir, ref: "refs/heads/feature" });
    assert.deepEqual(byFullRef.entries, byBranch.entries);

    const unknown = await loadGitReflog({ directory: dir, ref: "does-not-exist" });
    assert.deepEqual(unknown.entries, []);
    assert.equal(unknown.hasMore, false);
    assert.equal(unknown.nextOffset, 0);
    assert.equal(unknown.error, null);
  });

  test("paginates entries with offset, limit, and clamping", async () => {
    const dir = createRepo();
    commit(dir, "One");
    commit(dir, "Two");
    commit(dir, "Three");
    commit(dir, "Four");

    const first = await loadGitReflog({ directory: dir, ref: "HEAD", limit: 2 });
    assert.equal(first.entries.length, 2);
    assert.equal(first.hasMore, true);
    assert.equal(first.nextOffset, 2);
    assert.equal(first.entries[0]?.subject, "Four");
    assert.equal(first.entries[1]?.subject, "Three");

    const second = await loadGitReflog({
      directory: dir,
      ref: "HEAD",
      offset: 2,
      limit: 2,
    });
    assert.equal(second.entries.length, 2);
    assert.equal(second.hasMore, false);
    assert.equal(second.nextOffset, 4);
    assert.equal(second.entries[0]?.subject, "Two");
    assert.equal(second.entries[1]?.subject, "One");

    const clamped = await loadGitReflog({
      directory: dir,
      ref: "HEAD",
      offset: -5,
      limit: 0,
    });
    assert.equal(clamped.entries.length, 1);
    assert.equal(clamped.nextOffset, 1);
    assert.equal(clamped.hasMore, true);

    const beyond = await loadGitReflog({ directory: dir, ref: "HEAD", offset: 50, limit: 10 });
    assert.deepEqual(beyond.entries, []);
    assert.equal(beyond.hasMore, false);
    assert.equal(beyond.nextOffset, 50);
    assert.equal(beyond.error, null);
  });

  test("filters entries by text, kind, actor, exclusion, and ref before paginating", async () => {
    const dir = createRepo();
    commit(dir, "Initial work", { author: "Alice" });
    git(dir, ["checkout", "-b", "feature"]);
    commit(dir, "Feature work", { author: "Bob" });
    git(dir, ["reset", "--hard", "HEAD~1"], { author: "Alice" });

    const base: GitReflogSearchFilters = { text: [], exclude: [], actors: [], kinds: [] };
    const resets = await loadGitReflog({
      directory: dir,
      filters: { ...base, kinds: ["reset"] },
    });
    assert.ok(resets.entries.length > 0);
    assert.ok(resets.entries.every((entry) => entry.kind === "reset"));

    const feature = await loadGitReflog({
      directory: dir,
      filters: { ...base, text: ["feature"] },
    });
    assert.ok(feature.entries.length > 0);
    assert.ok(
      feature.entries.every((entry) =>
        `${entry.action} ${entry.subject} ${entry.ref}`.toLowerCase().includes("feature"),
      ),
    );

    const byBob = await loadGitReflog({
      directory: dir,
      filters: { ...base, actors: ["bob"] },
    });
    assert.ok(byBob.entries.length > 0);
    assert.ok(byBob.entries.every((entry) => entry.actor === "Bob"));

    const withoutFeature = await loadGitReflog({
      directory: dir,
      filters: { ...base, exclude: ["feature"] },
    });
    assert.ok(withoutFeature.entries.length > 0);
    assert.equal(
      withoutFeature.entries.filter((entry) =>
        `${entry.action} ${entry.subject} ${entry.ref}`.toLowerCase().includes("feature"),
      ).length,
      0,
    );

    const paged = await loadGitReflog({
      directory: dir,
      filters: { ...base, kinds: ["reset"] },
      limit: 1,
    });
    assert.equal(paged.entries.length, 1);
    assert.equal(paged.entries[0]?.kind, "reset");
    assert.equal(paged.hasMore, resets.entries.length > 1);
    assert.equal(paged.nextOffset, 1);

    const branchResets = await loadGitReflog({
      directory: dir,
      ref: "feature",
      filters: { ...base, kinds: ["reset"] },
    });
    assert.ok(branchResets.entries.length > 0);
    assert.ok(
      branchResets.entries.every((entry) => entry.ref === "feature" && entry.kind === "reset"),
    );
  });

  test("returns empty results for non-git, unborn, and reflog-disabled repositories", async () => {
    const plain = makeTempDir();
    const nonGit = await loadGitReflog({ directory: plain });
    assert.deepEqual(nonGit.entries, []);
    assert.equal(nonGit.hasMore, false);
    assert.equal(nonGit.nextOffset, 0);
    assert.equal(nonGit.error, null);

    const unborn = createRepo();
    const empty = await loadGitReflog({ directory: unborn });
    assert.deepEqual(empty.entries, []);
    assert.equal(empty.error, null);

    const noLogs = createRepo();
    git(noLogs, ["config", "core.logAllRefUpdates", "false"]);
    commit(noLogs, "No reflog");
    const disabled = await loadGitReflog({ directory: noLogs });
    assert.deepEqual(disabled.entries, []);
    assert.equal(disabled.hasMore, false);
    assert.equal(disabled.error, null);
  });
});

describe("loadGitRescue", () => {
  test("finds dangling commits with metadata, sorted newest first, with limit and truncation", async () => {
    const dir = createRepo();
    commit(dir, "Base");
    const olderDate = nextTimestamp();
    const newerDate = nextTimestamp();
    const older = danglingCommit(dir, "Lost feature", { author: "Alice", date: olderDate });
    const newer = danglingCommit(dir, "Lost later", { author: "Bob", date: newerDate });

    const all = await loadGitRescue({ directory: dir });
    assert.equal(all.error, null);
    assert.equal(all.truncated, false);
    assert.deepEqual(
      all.commits.map((entry) => entry.fullHash),
      [newer, older],
    );
    const olderEntry = all.commits.find((entry) => entry.fullHash === older);
    assert.ok(olderEntry);
    assert.equal(olderEntry.subject, "Lost feature");
    assert.equal(olderEntry.author, "Alice");
    assert.ok(olderEntry.hash.length > 0);
    assert.ok(older.startsWith(olderEntry.hash));
    assert.equal(olderEntry.timestamp, olderDate);
    assert.ok(olderEntry.date.length > 0);

    const limited = await loadGitRescue({ directory: dir, limit: 1 });
    assert.equal(limited.commits.length, 1);
    assert.equal(limited.commits[0]?.fullHash, newer);
    assert.equal(limited.truncated, true);
    assert.equal(limited.error, null);

    const clamped = await loadGitRescue({ directory: dir, limit: 0 });
    assert.equal(clamped.commits.length, 1);
    assert.equal(clamped.commits[0]?.fullHash, newer);

    const exact = await loadGitRescue({ directory: dir, limit: 2 });
    assert.equal(exact.commits.length, 2);
    assert.equal(exact.truncated, false);

    git(dir, ["branch", "keep", older]);
    const afterBranch = await loadGitRescue({ directory: dir });
    assert.deepEqual(
      afterBranch.commits.map((entry) => entry.fullHash),
      [newer],
    );
    assert.equal(afterBranch.truncated, false);
  });

  test("loads metadata across chunk boundaries without duplicating commits", async () => {
    const dir = createRepo();
    commit(dir, "Base");
    const tree = git(dir, ["rev-parse", "HEAD^{tree}"]).trim();
    const expected: string[] = [];
    for (let index = 0; index < 101; index += 1) {
      expected.push(
        git(dir, ["commit-tree", tree, "-m", `Lost ${index}`], { date: nextTimestamp() }).trim(),
      );
    }

    const result = await loadGitRescue({ directory: dir, limit: 200 });
    assert.equal(result.error, null);
    assert.equal(result.commits.length, 101);
    assert.equal(result.truncated, false);
    assert.deepEqual(
      result.commits.map((entry) => entry.fullHash),
      expected.slice().reverse(),
    );
    assert.equal(result.commits[0]?.subject, "Lost 100");
    assert.equal(result.commits[100]?.subject, "Lost 0");
  });

  test("returns empty results for non-git and empty repositories", async () => {
    const plain = makeTempDir();
    const nonGit = await loadGitRescue({ directory: plain });
    assert.deepEqual(nonGit.commits, []);
    assert.equal(nonGit.truncated, false);
    assert.equal(nonGit.error, null);

    const empty = createRepo();
    const emptyResult = await loadGitRescue({ directory: empty });
    assert.deepEqual(emptyResult.commits, []);
    assert.equal(emptyResult.truncated, false);
    assert.equal(emptyResult.error, null);
  });

  test("is read-only for both reflog and rescue lookups", async () => {
    const dir = createRepo();
    commit(dir, "Base");
    commit(dir, "Second");
    git(dir, ["reset", "--hard", "HEAD~1"]);
    danglingCommit(dir, "Lost work", { author: "Alice" });
    const before = repoSnapshot(dir);

    const reflog = await loadGitReflog({ directory: dir });
    const rescue = await loadGitRescue({ directory: dir });
    assert.ok(reflog.entries.length > 0);
    assert.equal(rescue.error, null);
    assert.ok(rescue.commits.length > 0);

    assert.deepEqual(repoSnapshot(dir), before);
    assert.equal(existsSync(join(dir, ".git", "lost-found")), false);
  });
});
