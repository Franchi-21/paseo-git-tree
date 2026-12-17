import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import { promisify } from "node:util";
import type { RpcInput } from "@getpaseo/plugin";
import type {
  GitCommit,
  GitTreeErrorCode,
  gitTreeCommitsRpc,
  gitTreeRpc,
  gitTreeSearchRpc,
} from "../shared/git-tree";

const execFileAsync = promisify(execFile);
const DEFAULT_PAGE_SIZE = 200;
const MAX_PAGE_SIZE = 500;
const DEFAULT_SEARCH_LIMIT = 100;
const MAX_SEARCH_LIMIT = 200;
const SEARCH_TIMEOUT_MS = 30_000;
const FULL_SCAN_TIMEOUT_MS = 30_000;
const FULL_SCAN_CACHE_LIMIT = 6;
const LOG_FORMAT =
  "--pretty=format:%H%x1f%P%x1f%h%x1f%an%x1f%ar%x1f%D%x1f%s%x1f%b";
const AUTHOR_COLLATOR = new Intl.Collator("es", { sensitivity: "base", numeric: true });

type CommitScanCacheEntry = {
  commits: GitCommit[];
};

const commitScanCache = new Map<string, CommitScanCacheEntry>();

type Branch = {
  name: string;
  current: boolean;
  hash: string;
  upstream: string | null;
  subject: string;
};

type Result = {
  isGitRepo: boolean;
  repoRoot: string | null;
  branch: string | null;
  detached: boolean;
  head: string | null;
  statusHeader: string | null;
  status: { code: string; path: string }[];
  branches: Branch[];
  error: string | null;
  refreshedAt: string;
};

type CommitPage = {
  commits: GitCommit[];
  hasMore: boolean;
  nextOffset: number;
  error: string | null;
  errorCode?: GitTreeErrorCode;
};

type SearchResult = {
  commits: GitCommit[];
  hasMore: boolean;
  error: string | null;
  errorCode?: GitTreeErrorCode;
};

type ParsedLogLine = Pick<
  GitCommit,
  "hash" | "fullHash" | "parents" | "author" | "date" | "refs" | "subject" | "body"
>;

function emptyResult(error: string | null, isGitRepo = false): Result {
  return {
    isGitRepo,
    repoRoot: null,
    branch: null,
    detached: false,
    head: null,
    statusHeader: null,
    status: [],
    branches: [],
    error,
    refreshedAt: new Date().toISOString(),
  };
}

function emptyPage(
  offset: number,
  error: string | null,
  errorCode?: GitTreeErrorCode,
): CommitPage {
  return {
    commits: [],
    hasMore: false,
    nextOffset: offset,
    error,
    ...(errorCode ? { errorCode } : {}),
  };
}

async function git(directory: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", directory, ...args], {
    maxBuffer: 8 * 1024 * 1024,
    timeout: 15_000,
    env: {
      ...process.env,
      LC_ALL: "C",
      GIT_OPTIONAL_LOCKS: "0",
    },
  });
  return stdout;
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const candidate = error as { stderr?: unknown; message?: unknown };
    if (typeof candidate.stderr === "string" && candidate.stderr.trim()) {
      return candidate.stderr.trim();
    }
    if (typeof candidate.message === "string") {
      return candidate.message;
    }
  }
  return String(error);
}

function commitLogArgs(): string[] {
  return [
    "log",
    "--decorate=short",
    "--date-order",
    "--date=relative",
    "--color=never",
    "-z",
    LOG_FORMAT,
  ];
}

function parseLogLine(line: string): ParsedLogLine | null {
  if (!line.includes("\x1f")) return null;
  const [
    fullHash = "",
    parentsRaw = "",
    hash = "",
    author = "",
    date = "",
    refsRaw = "",
    subject = "",
    bodyRaw = "",
  ] = line.split("\x1f");
  if (!fullHash) return null;
  return {
    hash,
    fullHash,
    parents: parentsRaw.split(" ").filter((parent) => parent.length > 0),
    author,
    date,
    refs: refsRaw
      .split(", ")
      .map((ref) => ref.trim())
      .filter((ref) => ref.length > 0),
    subject,
    body: bodyRaw.replace(/\r\n/g, "\n").trim(),
  };
}

function parseLogOutput(raw: string): GitCommit[] {
  const commits: GitCommit[] = [];
  for (const line of raw.split("\x00")) {
    const parsed = parseLogLine(line);
    if (parsed) commits.push(parsed);
  }
  return commits;
}

async function resolveLogRefs(directory: string, requestedBranch?: string): Promise<string[]> {
  if (requestedBranch) {
    try {
      await git(directory, [
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/heads/${requestedBranch}^{commit}`,
      ]);
      return [`refs/heads/${requestedBranch}`];
    } catch {
      // Branch disappeared or is invalid; fall back to all refs.
    }
  }
  return ["--all"];
}

async function resolveLogSelection(
  directory: string,
  requestedBranch?: string,
): Promise<{ refs: string[]; cacheKey: string }> {
  if (requestedBranch) {
    try {
      const oid = (
        await git(directory, [
          "rev-parse",
          "--verify",
          "--quiet",
          `refs/heads/${requestedBranch}^{commit}`,
        ])
      ).trim();
      if (oid) {
        return {
          refs: [`refs/heads/${requestedBranch}`],
          cacheKey: `branch:${requestedBranch}:${oid}`,
        };
      }
    } catch {
      // Branch disappeared or is invalid; fall back to all refs.
    }
  }
  const refsRaw = await git(directory, ["for-each-ref", "--format=%(refname) %(objectname)"]);
  const digest = createHash("sha1").update(refsRaw).digest("hex");
  return { refs: ["--all"], cacheKey: `all:${digest}` };
}

function isUnbornHistoryError(message: string): boolean {
  return /does not have any commits yet|bad default revision|unknown revision|ambiguous argument 'HEAD'/i.test(
    message,
  );
}

function collectAllCommits(
  directory: string,
  refs: string[],
): Promise<{ commits: GitCommit[]; error: string | null; errorCode?: GitTreeErrorCode }> {
  return new Promise((resolve) => {
    const child = spawn("git", ["-C", directory, ...commitLogArgs(), ...refs], {
      env: {
        ...process.env,
        LC_ALL: "C",
        GIT_OPTIONAL_LOCKS: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const decoder = new StringDecoder("utf8");
    const commits: GitCommit[] = [];
    let buffer = "";
    let stderr = "";
    let settled = false;

    const finish = (error: string | null, errorCode?: GitTreeErrorCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!child.killed) child.kill();
      resolve({ commits, error, ...(errorCode ? { errorCode } : {}) });
    };

    const timer = setTimeout(() => {
      finish(null, "historySortTimeout");
    }, FULL_SCAN_TIMEOUT_MS);

    const processRecord = (record: string) => {
      const commit = parseLogLine(record);
      if (commit) commits.push(commit);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      if (settled) return;
      buffer += decoder.write(chunk);
      let boundary = buffer.indexOf("\x00");
      while (boundary !== -1) {
        processRecord(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 1);
        boundary = buffer.indexOf("\x00");
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 4096) stderr = stderr.slice(-4096);
    });

    child.on("error", (error) => {
      finish(errorMessage(error));
    });

    child.on("close", (code) => {
      if (settled) return;
      buffer += decoder.end();
      if (buffer.length > 0) processRecord(buffer);
      if (code === 0) {
        finish(null);
        return;
      }
      const message = stderr.trim();
      if (isUnbornHistoryError(message) || /not a git repository/i.test(message)) {
        finish(null);
        return;
      }
      finish(message || `git log exited with code ${code ?? "unknown"}`);
    });
  });
}

async function loadAllCommitsCached(
  directory: string,
  requestedBranch?: string,
): Promise<{ commits: GitCommit[]; error: string | null; errorCode?: GitTreeErrorCode }> {
  const selection = await resolveLogSelection(directory, requestedBranch);
  const cacheKey = `${directory}\u0000${selection.cacheKey}`;
  const cached = commitScanCache.get(cacheKey);
  if (cached) return { commits: cached.commits, error: null };

  const result = await collectAllCommits(directory, selection.refs);
  if (result.error || result.errorCode || result.commits.length === 0) return result;

  while (commitScanCache.size >= FULL_SCAN_CACHE_LIMIT) {
    const oldestKey = commitScanCache.keys().next().value;
    if (oldestKey === undefined) break;
    commitScanCache.delete(oldestKey);
  }
  commitScanCache.set(cacheKey, { commits: result.commits });
  return result;
}

export async function loadGitTree({
  directory,
}: RpcInput<typeof gitTreeRpc>): Promise<Result> {
  try {
    const inside = await git(directory, ["rev-parse", "--is-inside-work-tree"]);
    if (inside.trim() !== "true") {
      return emptyResult(null);
    }

    const repoRoot = (await git(directory, ["rev-parse", "--show-toplevel"])).trim();

    let branch: string | null = null;
    let detached = false;
    let head: string | null = null;
    try {
      head = (await git(directory, ["rev-parse", "--short", "HEAD"])).trim();
      try {
        branch = (await git(directory, ["symbolic-ref", "--quiet", "--short", "HEAD"])).trim();
      } catch {
        detached = true;
      }
    } catch {
      // Unborn repository (no commits yet): still show the branch name.
      try {
        branch = (await git(directory, ["symbolic-ref", "--quiet", "--short", "HEAD"])).trim();
      } catch {
        detached = false;
      }
    }

    const statusRaw = await git(directory, ["status", "--porcelain=v1", "-b"]);
    const statusLines = statusRaw.split("\n").filter((line) => line.length > 0);
    let statusHeader: string | null = null;
    const status: { code: string; path: string }[] = [];
    for (const line of statusLines) {
      if (line.startsWith("## ")) {
        statusHeader = line.slice(3);
        continue;
      }
      if (line.length < 3) continue;
      status.push({
        code: line.slice(0, 2),
        path: line.slice(3),
      });
    }

    const branchRaw = await git(directory, [
      "for-each-ref",
      "--sort=-committerdate",
      `--format=%(HEAD)\x1f%(refname:short)\x1f%(objectname:short)\x1f%(upstream:short)\x1f%(subject)`,
      "refs/heads",
    ]);
    const branches: Branch[] = branchRaw
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => {
        const [headMark = "", name = "", hash = "", upstream = "", subject = ""] =
          line.split("\x1f");
        return {
          name,
          current: headMark.trim() === "*",
          hash,
          upstream: upstream.trim() ? upstream.trim() : null,
          subject,
        };
      });

    return {
      isGitRepo: true,
      repoRoot,
      branch,
      detached,
      head,
      statusHeader,
      status,
      branches,
      error: null,
      refreshedAt: new Date().toISOString(),
    };
  } catch (error) {
    const message = errorMessage(error);
    if (/not a git repository/i.test(message)) {
      return emptyResult(null);
    }
    return emptyResult(message);
  }
}

export async function loadGitCommits({
  directory,
  branch: requestedBranch,
  order: requestedOrder,
  offset: requestedOffset,
  limit: requestedLimit,
}: RpcInput<typeof gitTreeCommitsRpc>): Promise<CommitPage> {
  const offset = Math.max(0, Math.floor(requestedOffset ?? 0));
  const limit = Math.min(
    Math.max(1, Math.floor(requestedLimit ?? DEFAULT_PAGE_SIZE)),
    MAX_PAGE_SIZE,
  );
  const order = requestedOrder ?? "newest";

  if (order === "oldest" || order === "author") {
    try {
      const full = await loadAllCommitsCached(directory, requestedBranch);
      if (full.error || full.errorCode) return emptyPage(offset, full.error, full.errorCode);

      if (order === "oldest") {
        const total = full.commits.length;
        const end = Math.max(0, total - offset);
        const start = Math.max(0, end - limit);
        const page = full.commits.slice(start, end).reverse();
        const nextOffset = offset + page.length;
        return {
          commits: page,
          hasMore: page.length > 0 && nextOffset < total,
          nextOffset,
          error: null,
        };
      }

      const sorted = full.commits
        .slice()
        .sort((a, b) => AUTHOR_COLLATOR.compare(a.author, b.author));
      const page = sorted.slice(offset, offset + limit);
      const nextOffset = offset + page.length;
      return {
        commits: page,
        hasMore: nextOffset < sorted.length,
        nextOffset,
        error: null,
      };
    } catch (error) {
      const message = errorMessage(error);
      if (/not a git repository/i.test(message)) {
        return emptyPage(offset, null);
      }
      return emptyPage(offset, message);
    }
  }

  try {
    const refs = await resolveLogRefs(directory, requestedBranch);
    let raw: string;
    try {
      raw = await git(directory, [
        ...commitLogArgs(),
        "--skip",
        String(offset),
        "-n",
        String(limit + 1),
        ...refs,
      ]);
    } catch (error) {
      const message = errorMessage(error);
      if (isUnbornHistoryError(message)) {
        return emptyPage(offset, null);
      }
      throw error;
    }

    const commits = parseLogOutput(raw);
    const hasMore = commits.length > limit;
    const page = hasMore ? commits.slice(0, limit) : commits;
    return {
      commits: page,
      hasMore,
      nextOffset: offset + page.length,
      error: null,
    };
  } catch (error) {
    const message = errorMessage(error);
    if (/not a git repository/i.test(message)) {
      return emptyPage(offset, null);
    }
    return emptyPage(offset, message);
  }
}

export async function searchGitCommits({
  directory,
  branch: requestedBranch,
  query,
  limit: requestedLimit,
}: RpcInput<typeof gitTreeSearchRpc>): Promise<SearchResult> {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) {
    return { commits: [], hasMore: false, error: null };
  }

  const limit = Math.min(
    Math.max(1, Math.floor(requestedLimit ?? DEFAULT_SEARCH_LIMIT)),
    MAX_SEARCH_LIMIT,
  );

  let refs: string[];
  try {
    refs = await resolveLogRefs(directory, requestedBranch);
  } catch (error) {
    return { commits: [], hasMore: false, error: errorMessage(error) };
  }

  return new Promise<SearchResult>((resolve) => {
    const child = spawn("git", ["-C", directory, ...commitLogArgs(), ...refs], {
      env: {
        ...process.env,
        LC_ALL: "C",
        GIT_OPTIONAL_LOCKS: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const decoder = new StringDecoder("utf8");
    const commits: GitCommit[] = [];
    let hasMore = false;
    let buffer = "";
    let stderr = "";
    let settled = false;

    const finish = (error: string | null, errorCode?: GitTreeErrorCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!child.killed) child.kill();
      resolve({ commits, hasMore, error, ...(errorCode ? { errorCode } : {}) });
    };

    const timer = setTimeout(() => {
      finish(null, "searchTimeout");
    }, SEARCH_TIMEOUT_MS);

    const processRecord = (record: string) => {
      if (settled) return;
      const commit = parseLogLine(record);
      if (!commit) return;
      const haystack = `${commit.hash} ${commit.fullHash} ${commit.subject} ${commit.body} ${commit.author} ${commit.refs.join(" ")}`.toLowerCase();
      if (!tokens.every((token) => haystack.includes(token))) return;
      if (commits.length >= limit) {
        hasMore = true;
        finish(null);
        return;
      }
      commits.push(commit);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      if (settled) return;
      buffer += decoder.write(chunk);
      let boundary = buffer.indexOf("\x00");
      while (!settled && boundary !== -1) {
        const record = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 1);
        processRecord(record);
        if (settled) return;
        boundary = buffer.indexOf("\x00");
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 4096) stderr = stderr.slice(-4096);
    });

    child.on("error", (error) => {
      finish(errorMessage(error));
    });

    child.on("close", (code) => {
      if (settled) return;
      buffer += decoder.end();
      if (buffer.length > 0) processRecord(buffer);
      if (settled) return;
      if (code === 0) {
        finish(null);
        return;
      }
      const message = stderr.trim();
      if (isUnbornHistoryError(message)) {
        finish(null);
        return;
      }
      finish(message || `git log exited with code ${code ?? "unknown"}`);
    });
  });
}
