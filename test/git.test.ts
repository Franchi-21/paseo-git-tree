import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, test, vi } from "vitest";
import { loadGitCommits, loadGitTree, searchGitCommits } from "../server/git";

const tempDirs: string[] = [];
let timestamp = Date.UTC(2024, 0, 1, 0, 0, 0) / 1000;

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "git-tree-test-"));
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

function shortHash(dir: string): string {
  return git(dir, ["rev-parse", "--short", "HEAD"]).trim();
}

type CommitSpec = {
  subject: string;
  body?: string;
  author?: string;
};

function createHistoryRepo(specs: CommitSpec[]): {
  dir: string;
  commits: { hash: string; fullHash: string; subject: string; author: string }[];
} {
  const dir = createRepo();
  const commits = specs.map((spec) => {
    const author = spec.author ?? "Test Author";
    const message = spec.body ? `${spec.subject}\n\n${spec.body}` : spec.subject;
    const fullHash = commit(dir, message, { author });
    return { hash: shortHash(dir), fullHash, subject: spec.subject, author };
  });
  return { dir, commits };
}

describe("loadGitTree", () => {
  test("reports a plain directory as not a git repository", async () => {
    const dir = makeTempDir();
    const result = await loadGitTree({ directory: dir });

    assert.equal(result.isGitRepo, false);
    assert.equal(result.repoRoot, null);
    assert.equal(result.branch, null);
    assert.equal(result.detached, false);
    assert.equal(result.head, null);
    assert.deepEqual(result.status, []);
    assert.deepEqual(result.branches, []);
    assert.equal(result.error, null);
  });

  test("reads the branch name of an unborn repository", async () => {
    const dir = createRepo();
    const result = await loadGitTree({ directory: dir });

    assert.equal(result.isGitRepo, true);
    assert.equal(result.repoRoot, dir);
    assert.equal(result.branch, "main");
    assert.equal(result.detached, false);
    assert.equal(result.head, null);
    assert.deepEqual(result.status, []);
    assert.deepEqual(result.branches, []);
    assert.equal(result.error, null);
    assert.ok(result.statusHeader?.includes("main"));
  });

  test("reads branch, head, status entries, and branch metadata", async () => {
    const dir = createRepo();
    writeFileSync(join(dir, "tracked.txt"), "one\n");
    git(dir, ["add", "tracked.txt"]);
    const firstHash = commit(dir, "initial");

    writeFileSync(join(dir, "tracked.txt"), "two\n");
    writeFileSync(join(dir, "untracked.txt"), "new\n");
    writeFileSync(join(dir, "staged.txt"), "staged\n");
    git(dir, ["add", "staged.txt"]);
    git(dir, ["config", "remote.origin.url", "."]);
    git(dir, ["config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"]);
    git(dir, ["branch", "feature"]);
    git(dir, ["update-ref", "refs/remotes/origin/feature", firstHash]);
    git(dir, ["config", "branch.feature.remote", "origin"]);
    git(dir, ["config", "branch.feature.merge", "refs/heads/feature"]);

    const result = await loadGitTree({ directory: dir });

    assert.equal(result.isGitRepo, true);
    assert.equal(result.repoRoot, dir);
    assert.equal(result.branch, "main");
    assert.equal(result.detached, false);
    assert.ok(result.head);
    assert.ok(firstHash.startsWith(result.head));
    assert.ok(result.statusHeader?.includes("main"));
    assert.ok(!Number.isNaN(Date.parse(result.refreshedAt)));
    assert.equal(result.error, null);

    const statusByPath = new Map(result.status.map((entry) => [entry.path, entry.code]));
    assert.equal(statusByPath.get("tracked.txt"), " M");
    assert.equal(statusByPath.get("untracked.txt"), "??");
    assert.equal(statusByPath.get("staged.txt"), "A ");

    const branchesByName = new Map(result.branches.map((branch) => [branch.name, branch]));
    assert.equal(branchesByName.size, 2);

    const main = branchesByName.get("main");
    assert.ok(main);
    assert.equal(main.current, true);
    assert.equal(main.upstream, null);
    assert.equal(main.subject, "initial");
    assert.ok(firstHash.startsWith(main.hash));

    const feature = branchesByName.get("feature");
    assert.ok(feature);
    assert.equal(feature.current, false);
    assert.equal(feature.upstream, "origin/feature");
    assert.equal(feature.subject, "initial");
    assert.ok(firstHash.startsWith(feature.hash));
  });

  test("reports detached HEAD", async () => {
    const dir = createRepo();
    commit(dir, "one");
    git(dir, ["checkout", "--detach"]);

    const result = await loadGitTree({ directory: dir });

    assert.equal(result.isGitRepo, true);
    assert.equal(result.detached, true);
    assert.equal(result.branch, null);
    assert.ok(result.head);
    assert.equal(result.error, null);
  });
});

describe("loadGitCommits", () => {
  test("paginates newest first", async () => {
    const { dir } = createHistoryRepo([
      { subject: "c1" },
      { subject: "c2" },
      { subject: "c3" },
      { subject: "c4" },
      { subject: "c5" },
    ]);

    const page1 = await loadGitCommits({ directory: dir, limit: 2, offset: 0 });
    assert.deepEqual(page1.commits.map((entry) => entry.subject), ["c5", "c4"]);
    assert.equal(page1.hasMore, true);
    assert.equal(page1.nextOffset, 2);
    assert.equal(page1.error, null);

    const page2 = await loadGitCommits({ directory: dir, limit: 2, offset: 2 });
    assert.deepEqual(page2.commits.map((entry) => entry.subject), ["c3", "c2"]);
    assert.equal(page2.hasMore, true);
    assert.equal(page2.nextOffset, 4);

    const page3 = await loadGitCommits({ directory: dir, limit: 2, offset: 4 });
    assert.deepEqual(page3.commits.map((entry) => entry.subject), ["c1"]);
    assert.equal(page3.hasMore, false);
    assert.equal(page3.nextOffset, 5);
  });

  test("paginates oldest first in chronological pages", async () => {
    const { dir } = createHistoryRepo([
      { subject: "c1" },
      { subject: "c2" },
      { subject: "c3" },
      { subject: "c4" },
      { subject: "c5" },
    ]);

    const page1 = await loadGitCommits({ directory: dir, order: "oldest", limit: 2, offset: 0 });
    assert.deepEqual(page1.commits.map((entry) => entry.subject), ["c1", "c2"]);
    assert.equal(page1.hasMore, true);
    assert.equal(page1.nextOffset, 2);

    const page2 = await loadGitCommits({ directory: dir, order: "oldest", limit: 2, offset: 2 });
    assert.deepEqual(page2.commits.map((entry) => entry.subject), ["c3", "c4"]);
    assert.equal(page2.hasMore, true);
    assert.equal(page2.nextOffset, 4);

    const page3 = await loadGitCommits({ directory: dir, order: "oldest", limit: 2, offset: 4 });
    assert.deepEqual(page3.commits.map((entry) => entry.subject), ["c5"]);
    assert.equal(page3.hasMore, false);
    assert.equal(page3.nextOffset, 5);

    const beyond = await loadGitCommits({ directory: dir, order: "oldest", limit: 2, offset: 10 });
    assert.deepEqual(beyond.commits, []);
    assert.equal(beyond.hasMore, false);
  });

  test("sorts by author with the Spanish collator and paginates", async () => {
    const specs: CommitSpec[] = [
      { subject: "z", author: "Zoe" },
      { subject: "a1", author: "Ana" },
      { subject: "al", author: "Álvaro" },
      { subject: "a2", author: "Ana" },
      { subject: "b", author: "Beto" },
    ];
    const { dir } = createHistoryRepo(specs);
    const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });
    const expected = [...specs]
      .reverse()
      .sort((a, b) => collator.compare(a.author ?? "Test Author", b.author ?? "Test Author"))
      .map((spec) => spec.subject);

    const full = await loadGitCommits({ directory: dir, order: "author", limit: 10 });
    assert.deepEqual(full.commits.map((entry) => entry.subject), expected);
    assert.equal(full.hasMore, false);
    assert.equal(full.nextOffset, 5);

    const page1 = await loadGitCommits({ directory: dir, order: "author", limit: 2 });
    assert.deepEqual(page1.commits.map((entry) => entry.subject), expected.slice(0, 2));
    assert.equal(page1.hasMore, true);
    assert.equal(page1.nextOffset, 2);

    const page2 = await loadGitCommits({ directory: dir, order: "author", limit: 2, offset: 2 });
    assert.deepEqual(page2.commits.map((entry) => entry.subject), expected.slice(2, 4));
    assert.equal(page2.hasMore, true);
    assert.equal(page2.nextOffset, 4);

    const page3 = await loadGitCommits({ directory: dir, order: "author", limit: 2, offset: 4 });
    assert.deepEqual(page3.commits.map((entry) => entry.subject), expected.slice(4, 5));
    assert.equal(page3.hasMore, false);
    assert.equal(page3.nextOffset, 5);
  });

  test("filters by local branch and falls back to all refs for unknown branches", async () => {
    const dir = createRepo();
    commit(dir, "c1");
    const firstHash = git(dir, ["rev-parse", "HEAD"]).trim();
    commit(dir, "c2");
    git(dir, ["checkout", "-b", "feature", firstHash]);
    commit(dir, "f2");

    const all = await loadGitCommits({ directory: dir, limit: 10 });
    assert.deepEqual(
      all.commits.map((entry) => entry.subject).sort(),
      ["c1", "c2", "f2"],
    );

    const feature = await loadGitCommits({ directory: dir, branch: "feature", limit: 10 });
    assert.deepEqual(feature.commits.map((entry) => entry.subject), ["f2", "c1"]);

    const featureOldest = await loadGitCommits({
      directory: dir,
      branch: "feature",
      order: "oldest",
      limit: 10,
    });
    assert.deepEqual(featureOldest.commits.map((entry) => entry.subject), ["c1", "f2"]);

    const missing = await loadGitCommits({ directory: dir, branch: "does-not-exist", limit: 10 });
    assert.deepEqual(
      missing.commits.map((entry) => entry.subject).sort(),
      ["c1", "c2", "f2"],
    );

    const missingOldest = await loadGitCommits({
      directory: dir,
      branch: "does-not-exist",
      order: "oldest",
      limit: 10,
    });
    assert.deepEqual(missingOldest.commits.map((entry) => entry.subject), ["c1", "c2", "f2"]);
  });

  test("clamps limit and offset values", async () => {
    const { dir } = createHistoryRepo([
      { subject: "c1" },
      { subject: "c2" },
      { subject: "c3" },
    ]);

    const zeroLimit = await loadGitCommits({ directory: dir, limit: 0, offset: 0 });
    assert.equal(zeroLimit.commits.length, 1);
    assert.equal(zeroLimit.commits[0]?.subject, "c3");
    assert.equal(zeroLimit.hasMore, true);

    const hugeLimit = await loadGitCommits({ directory: dir, limit: 999, offset: 0 });
    assert.equal(hugeLimit.commits.length, 3);
    assert.equal(hugeLimit.hasMore, false);

    const negativeOffset = await loadGitCommits({ directory: dir, limit: 2, offset: -5 });
    assert.deepEqual(negativeOffset.commits.map((entry) => entry.subject), ["c3", "c2"]);
    assert.equal(negativeOffset.nextOffset, 2);
  });

  test("returns empty pages for non-repositories and unborn repositories", async () => {
    const plainDir = makeTempDir();
    const nonRepoNewest = await loadGitCommits({ directory: plainDir });
    assert.deepEqual(nonRepoNewest.commits, []);
    assert.equal(nonRepoNewest.error, null);

    const nonRepoOldest = await loadGitCommits({ directory: plainDir, order: "oldest" });
    assert.deepEqual(nonRepoOldest.commits, []);
    assert.equal(nonRepoOldest.error, null);

    const unbornDir = createRepo();
    for (const order of ["newest", "oldest", "author"] as const) {
      const page = await loadGitCommits({ directory: unbornDir, order });
      assert.deepEqual(page.commits, []);
      assert.equal(page.hasMore, false);
      assert.equal(page.error, null);
    }
  });

  test("parses commit messages, refs, and merge parents", async () => {
    const dir = createRepo();
    commit(dir, "Fix parser\n\nLine one\r\nLine two");
    const firstHash = git(dir, ["rev-parse", "HEAD"]).trim();
    git(dir, ["tag", "v1.0"]);
    git(dir, ["update-ref", "refs/remotes/origin/main", firstHash]);

    const page = await loadGitCommits({ directory: dir, limit: 10 });
    const parsed = page.commits[0];
    assert.ok(parsed);
    assert.equal(parsed.subject, "Fix parser");
    assert.equal(parsed.body, "Line one\nLine two");
    assert.equal(parsed.body.includes("\r"), false);
    assert.deepEqual(parsed.parents, []);
    assert.equal(parsed.fullHash, firstHash);
    assert.ok(firstHash.startsWith(parsed.hash));
    assert.ok(parsed.refs.includes("HEAD -> main"));
    assert.ok(parsed.refs.includes("tag: v1.0"));
    assert.ok(parsed.refs.includes("origin/main"));

    git(dir, ["checkout", "-b", "side"]);
    commit(dir, "Side work");
    git(dir, ["checkout", "main"]);
    commit(dir, "Main work");
    git(dir, ["merge", "--no-ff", "side", "-m", "Merge side"]);

    const mergePage = await loadGitCommits({ directory: dir, limit: 1 });
    const mergeCommit = mergePage.commits[0];
    assert.ok(mergeCommit);
    assert.equal(mergeCommit.subject, "Merge side");
    assert.equal(mergeCommit.parents.length, 2);
    for (const parent of mergeCommit.parents) {
      assert.match(parent, /^[0-9a-f]{40}$/);
    }
    assert.equal(mergePage.hasMore, true);
  });

  test("invalidates the scan cache when refs change", async () => {
    const { dir } = createHistoryRepo([
      { subject: "c1" },
      { subject: "c2" },
    ]);

    const oldestBefore = await loadGitCommits({ directory: dir, order: "oldest", limit: 10 });
    assert.deepEqual(oldestBefore.commits.map((entry) => entry.subject), ["c1", "c2"]);

    commit(dir, "c3");
    const oldestAfter = await loadGitCommits({ directory: dir, order: "oldest", limit: 10 });
    assert.deepEqual(oldestAfter.commits.map((entry) => entry.subject), ["c1", "c2", "c3"]);

    const authorBefore = await loadGitCommits({ directory: dir, order: "author", limit: 10 });
    assert.equal(authorBefore.commits.length, 3);

    commit(dir, "c4");
    const authorAfter = await loadGitCommits({ directory: dir, order: "author", limit: 10 });
    assert.equal(authorAfter.commits.length, 4);
    assert.ok(authorAfter.commits.some((entry) => entry.subject === "c4"));
  });
});

describe("searchGitCommits", () => {
  async function createSearchRepo() {
    const dir = createRepo();
    const firstFull = commit(dir, "Fix login bug\n\nHandles retry\n\nCloses #42", {
      author: "Alice Dev",
    });
    const c1 = { hash: shortHash(dir), fullHash: firstFull };
    git(dir, ["tag", "v1.0"]);

    const secondFull = commit(dir, "Add search\n\nFind commits quickly", { author: "Bob Dev" });
    const c2 = { hash: shortHash(dir), fullHash: secondFull };

    git(dir, ["checkout", "-b", "feature", firstFull]);
    const thirdFull = commit(dir, "Fix logout bug", { author: "Alice Dev" });
    const c3 = { hash: shortHash(dir), fullHash: thirdFull };

    return { dir, c1, c2, c3 };
  }

  test("matches subjects case-insensitively and requires all tokens", async () => {
    const { dir, c1, c3 } = await createSearchRepo();

    const login = await searchGitCommits({ directory: dir, query: "LOGIN" });
    assert.deepEqual(login.commits.map((entry) => entry.fullHash), [c1.fullHash]);
    assert.equal(login.error, null);

    const multi = await searchGitCommits({ directory: dir, query: "fix bug" });
    assert.deepEqual(
      multi.commits.map((entry) => entry.fullHash).sort(),
      [c1.fullHash, c3.fullHash].sort(),
    );

    const sameToken = await searchGitCommits({ directory: dir, query: "login logout" });
    assert.deepEqual(sameToken.commits, []);
  });

  test("matches author, body, hashes, and refs", async () => {
    const { dir, c1, c2, c3 } = await createSearchRepo();

    const body = await searchGitCommits({ directory: dir, query: "retry" });
    assert.deepEqual(body.commits.map((entry) => entry.fullHash), [c1.fullHash]);

    const author = await searchGitCommits({ directory: dir, query: "alice" });
    assert.deepEqual(
      author.commits.map((entry) => entry.fullHash).sort(),
      [c1.fullHash, c3.fullHash].sort(),
    );

    const hash = await searchGitCommits({ directory: dir, query: c2.hash });
    assert.deepEqual(hash.commits.map((entry) => entry.fullHash), [c2.fullHash]);

    const tag = await searchGitCommits({ directory: dir, query: "v1.0" });
    assert.deepEqual(tag.commits.map((entry) => entry.fullHash), [c1.fullHash]);

    const branch = await searchGitCommits({ directory: dir, query: "feature" });
    assert.deepEqual(branch.commits.map((entry) => entry.fullHash), [c3.fullHash]);
  });

  test("respects limits and reports hasMore", async () => {
    const { dir } = await createSearchRepo();

    const limited = await searchGitCommits({ directory: dir, query: "bug", limit: 1 });
    assert.equal(limited.commits.length, 1);
    assert.equal(limited.hasMore, true);
    assert.equal(limited.error, null);

    const exact = await searchGitCommits({ directory: dir, query: "bug", limit: 2 });
    assert.equal(exact.commits.length, 2);
    assert.equal(exact.hasMore, false);

    const generous = await searchGitCommits({ directory: dir, query: "bug", limit: 10 });
    assert.equal(generous.commits.length, 2);
    assert.equal(generous.hasMore, false);
  });

  test("filters by branch and falls back to all refs for unknown branches", async () => {
    const { dir, c3 } = await createSearchRepo();

    const mainCommitOnly = await searchGitCommits({
      directory: dir,
      branch: "main",
      query: "login",
    });
    assert.equal(mainCommitOnly.commits.length, 1);

    const mainNoLogout = await searchGitCommits({
      directory: dir,
      query: "logout",
      branch: "main",
    });
    assert.deepEqual(mainNoLogout.commits, []);
    assert.equal(mainNoLogout.error, null);

    const featureLogout = await searchGitCommits({
      directory: dir,
      query: "logout",
      branch: "feature",
    });
    assert.deepEqual(featureLogout.commits.map((entry) => entry.fullHash), [c3.fullHash]);

    const missingBranch = await searchGitCommits({
      directory: dir,
      query: "logout",
      branch: "does-not-exist",
    });
    assert.deepEqual(missingBranch.commits.map((entry) => entry.fullHash), [c3.fullHash]);
  });

  test("handles blank queries and non-repositories", async () => {
    const plainDir = makeTempDir();

    for (const query of ["", "   ", "\t\n"]) {
      const result = await searchGitCommits({ directory: plainDir, query });
      assert.deepEqual(result.commits, []);
      assert.equal(result.hasMore, false);
      assert.equal(result.error, null);
    }

    const { dir } = await createSearchRepo();
    const blank = await searchGitCommits({ directory: dir, query: "  " });
    assert.deepEqual(blank.commits, []);
    assert.equal(blank.error, null);

    const nonRepo = await searchGitCommits({ directory: plainDir, query: "login" });
    assert.deepEqual(nonRepo.commits, []);
    assert.equal(nonRepo.hasMore, false);
    assert.ok(nonRepo.error);
  });
});

describe("error paths and cache eviction", () => {
  test("evicts the oldest scan cache entry beyond the cache limit", async () => {
    const dir = createRepo();
    const fullHash = commit(dir, "c1");
    const branches = ["b1", "b2", "b3", "b4", "b5", "b6", "b7"];
    for (const branch of branches) {
      git(dir, ["branch", branch]);
    }

    const deleteSpy = vi.spyOn(Map.prototype, "delete");
    try {
      for (const branch of branches.slice(0, 6)) {
        const page = await loadGitCommits({
          directory: dir,
          branch,
          order: "oldest",
          limit: 1,
        });
        assert.deepEqual(page.commits.map((entry) => entry.subject), ["c1"]);
      }

      deleteSpy.mockClear();
      const seventh = await loadGitCommits({
        directory: dir,
        branch: "b7",
        order: "oldest",
        limit: 1,
      });
      assert.deepEqual(seventh.commits.map((entry) => entry.subject), ["c1"]);
      const evictedKey = `${dir}\u0000branch:b1:${fullHash}`;
      assert.ok(
        deleteSpy.mock.calls.some(([key]) => key === evictedKey),
        "expected seventh entry to evict the first cached branch",
      );

      deleteSpy.mockClear();
      const recomputed = await loadGitCommits({
        directory: dir,
        branch: "b1",
        order: "oldest",
        limit: 1,
      });
      assert.deepEqual(recomputed.commits.map((entry) => entry.subject), ["c1"]);
      const secondEvictedKey = `${dir}\u0000branch:b2:${fullHash}`;
      assert.ok(deleteSpy.mock.calls.some(([key]) => key === secondEvictedKey));
    } finally {
      deleteSpy.mockRestore();
    }
  });

  test("surfaces spawn failures when git is unavailable", async () => {
    const dir = createRepo();
    commit(dir, "c1");
    const originalPath = process.env.PATH;
    process.env.PATH = makeTempDir();
    try {
      const tree = await loadGitTree({ directory: dir });
      assert.equal(tree.isGitRepo, false);
      assert.ok(tree.error);

      const newest = await loadGitCommits({ directory: dir, limit: 10 });
      assert.deepEqual(newest.commits, []);
      assert.ok(newest.error);

      const oldest = await loadGitCommits({ directory: dir, order: "oldest", limit: 10 });
      assert.deepEqual(oldest.commits, []);
      assert.ok(oldest.error);

      const search = await searchGitCommits({ directory: dir, query: "c1" });
      assert.deepEqual(search.commits, []);
      assert.equal(search.hasMore, false);
      assert.ok(search.error);
    } finally {
      process.env.PATH = originalPath;
    }
  });

  test("returns errors for refs pointing to missing objects", async () => {
    const dir = createRepo();
    commit(dir, "c1");
    writeFileSync(join(dir, ".git", "refs", "heads", "broken"), `${"0".repeat(40)}\n`);

    const newest = await loadGitCommits({ directory: dir, order: "newest", limit: 10 });
    assert.deepEqual(newest.commits, []);
    assert.ok(newest.error);

    const oldest = await loadGitCommits({ directory: dir, order: "oldest", limit: 10 });
    assert.deepEqual(oldest.commits, []);
    assert.ok(oldest.error);

    const author = await loadGitCommits({ directory: dir, order: "author", limit: 10 });
    assert.deepEqual(author.commits, []);
    assert.ok(author.error);

    const search = await searchGitCommits({ directory: dir, query: "c1" });
    assert.deepEqual(search.commits, []);
    assert.equal(search.hasMore, false);
    assert.ok(search.error);
  });

  test("returns timeout error codes when git log hangs", async () => {
    const dir = createRepo();
    commit(dir, "c1");
    const fakeBin = makeTempDir();
    const fakeGit = join(fakeBin, "git");
    writeFileSync(
      fakeGit,
      `#!/bin/sh
for arg in "$@"; do
  if [ "$arg" = "log" ]; then
    if [ -n "$FAKE_GIT_LOG_MARKER" ]; then
      > "$FAKE_GIT_LOG_MARKER"
    fi
    exec /bin/sleep 30
  fi
done
exit 0
`,
      { mode: 0o755 },
    );

    const waitForFile = async (path: string) => {
      for (let attempt = 0; attempt < 1000; attempt += 1) {
        if (existsSync(path)) return;
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      throw new Error(`timed out waiting for ${path}`);
    };

    const originalPath = process.env.PATH;
    const originalMarker = process.env.FAKE_GIT_LOG_MARKER;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    process.env.PATH = fakeBin;
    try {
      const oldestMarker = join(makeTempDir(), "oldest-started");
      process.env.FAKE_GIT_LOG_MARKER = oldestMarker;
      const oldestPromise = loadGitCommits({ directory: dir, order: "oldest", limit: 10 });
      await waitForFile(oldestMarker);
      await vi.advanceTimersByTimeAsync(30_000);
      const oldest = await oldestPromise;
      assert.deepEqual(oldest.commits, []);
      assert.equal(oldest.error, null);
      assert.equal(oldest.errorCode, "historySortTimeout");

      const searchMarker = join(makeTempDir(), "search-started");
      process.env.FAKE_GIT_LOG_MARKER = searchMarker;
      const searchPromise = searchGitCommits({ directory: dir, query: "c1" });
      await waitForFile(searchMarker);
      await vi.advanceTimersByTimeAsync(30_000);
      const search = await searchPromise;
      assert.deepEqual(search.commits, []);
      assert.equal(search.hasMore, false);
      assert.equal(search.error, null);
      assert.equal(search.errorCode, "searchTimeout");
    } finally {
      process.env.PATH = originalPath;
      if (originalMarker === undefined) {
        delete process.env.FAKE_GIT_LOG_MARKER;
      } else {
        process.env.FAKE_GIT_LOG_MARKER = originalMarker;
      }
      vi.useRealTimers();
    }
  });
});

describe("read-only behavior", () => {
  test("does not modify worktree status, refs, or create lock files", async () => {
    const dir = createRepo();
    writeFileSync(join(dir, "tracked.txt"), "one\n");
    git(dir, ["add", "tracked.txt"]);
    commit(dir, "initial");

    writeFileSync(join(dir, "tracked.txt"), "two\n");
    writeFileSync(join(dir, "untracked.txt"), "new\n");
    writeFileSync(join(dir, "staged.txt"), "staged\n");
    git(dir, ["add", "staged.txt"]);

    const snapshot = () => ({
      status: git(dir, ["status", "--porcelain=v1", "-b"]),
      refs: git(dir, ["show-ref"]),
      head: git(dir, ["rev-parse", "HEAD"]).trim(),
    });

    const before = snapshot();

    await loadGitTree({ directory: dir });
    await loadGitCommits({ directory: dir, order: "newest", limit: 10 });
    await loadGitCommits({ directory: dir, order: "oldest", limit: 10 });
    await loadGitCommits({ directory: dir, order: "author", limit: 10 });
    await searchGitCommits({ directory: dir, query: "initial" });

    const after = snapshot();
    assert.deepEqual(after, before);
    assert.equal(existsSync(join(dir, ".git", "index.lock")), false);
  });
});
