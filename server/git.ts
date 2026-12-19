import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import { promisify } from "node:util";
import type { RpcInput } from "@getpaseo/plugin";
import type {
  GitCommit,
  GitCommitSearchFilters,
  GitReflogEntry,
  GitReflogKind,
  GitRescueCommit,
  GitTreeErrorCode,
  gitTreeCommitsRpc,
  gitTreeReflogRpc,
  gitTreeRescueRpc,
  gitTreeRpc,
  gitTreeSearchRpc,
} from "../shared/git-tree";
import { matchesReflogSearch } from "../shared/rescue-search";

const execFileAsync = promisify(execFile);
const DEFAULT_PAGE_SIZE = 200;
const MAX_PAGE_SIZE = 500;
const DEFAULT_SEARCH_LIMIT = 100;
const MAX_SEARCH_LIMIT = 200;
const MAX_SEARCH_MATCHES = 1000;
const SEARCH_TIMEOUT_MS = 30_000;
const FULL_SCAN_TIMEOUT_MS = 30_000;
const FULL_SCAN_CACHE_LIMIT = 6;
const DEFAULT_REFLOG_LIMIT = 100;
const MAX_REFLOG_LIMIT = 500;
const DEFAULT_RESCUE_LIMIT = 100;
const MAX_RESCUE_LIMIT = 200;
const MAX_RESCUE_HASHES = 500;
const RESCUE_TIMEOUT_MS = 30_000;
const RESCUE_METADATA_CHUNK = 100;
const LOG_FORMAT =
  "--pretty=format:%H%x1f%P%x1f%h%x1f%an%x1f%ar%x1f%D%x1f%s%x1f%b%x1f%ct";
const REFLOG_FORMAT =
  "--format=%H%x1f%h%x1f%gD%x1f%gs%x1f%s%x1f%gn";
const RESCUE_FORMAT =
  "--format=%H%x1f%h%x1f%an%x1f%ar%x1f%ct%x1f%s";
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
  userName: string | null;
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
  nextOffset: number;
  error: string | null;
  errorCode?: GitTreeErrorCode;
};

type ReflogPage = {
  entries: GitReflogEntry[];
  hasMore: boolean;
  nextOffset: number;
  error: string | null;
  errorCode?: GitTreeErrorCode;
};

type RescueResult = {
  commits: GitRescueCommit[];
  truncated: boolean;
  error: string | null;
  errorCode?: GitTreeErrorCode;
};

type DanglingScan = {
  hashes: string[];
  truncated: boolean;
  error: string | null;
  errorCode?: GitTreeErrorCode;
};

type ParsedLogLine = Pick<
  GitCommit,
  "hash" | "fullHash" | "parents" | "author" | "date" | "timestamp" | "refs" | "subject" | "body"
>;

function emptyResult(error: string | null, isGitRepo = false): Result {
  return {
    isGitRepo,
    repoRoot: null,
    branch: null,
    detached: false,
    head: null,
    userName: null,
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

type HistoryOptions = {
  noMerges?: boolean;
  firstParent?: boolean;
};

function historyFilterArgs(options: HistoryOptions): string[] {
  const args: string[] = [];
  if (options.noMerges) args.push("--no-merges");
  if (options.firstParent) args.push("--first-parent");
  return args;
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
    timestampRaw = "",
  ] = line.split("\x1f");
  if (!fullHash) return null;
  const timestamp = Number.parseInt(timestampRaw, 10);
  return {
    hash,
    fullHash,
    parents: parentsRaw.split(" ").filter((parent) => parent.length > 0),
    author,
    date,
    timestamp: Number.isFinite(timestamp) ? timestamp : 0,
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
  options: HistoryOptions = {},
): Promise<{ commits: GitCommit[]; error: string | null; errorCode?: GitTreeErrorCode }> {
  return new Promise((resolve) => {
    const child = spawn(
      "git",
      ["-C", directory, ...commitLogArgs(), ...historyFilterArgs(options), ...refs],
      {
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
  options: HistoryOptions = {},
): Promise<{ commits: GitCommit[]; error: string | null; errorCode?: GitTreeErrorCode }> {
  const selection = await resolveLogSelection(directory, requestedBranch);
  const optionKey = `${options.noMerges ? "nm" : ""}${options.firstParent ? "fp" : ""}`;
  const cacheKey = optionKey
    ? `${directory}\u0000${selection.cacheKey}\u0000${optionKey}`
    : `${directory}\u0000${selection.cacheKey}`;
  const cached = commitScanCache.get(cacheKey);
  if (cached) return { commits: cached.commits, error: null };

  const result = await collectAllCommits(directory, selection.refs, options);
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
    let userName: string | null = null;
    try {
      const rawUserName = (await git(directory, ["config", "--get", "user.name"])).trim();
      userName = rawUserName || null;
    } catch {
      userName = null;
    }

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
      userName,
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
  noMerges,
  firstParent,
  offset: requestedOffset,
  limit: requestedLimit,
}: RpcInput<typeof gitTreeCommitsRpc>): Promise<CommitPage> {
  const offset = Math.max(0, Math.floor(requestedOffset ?? 0));
  const limit = Math.min(
    Math.max(1, Math.floor(requestedLimit ?? DEFAULT_PAGE_SIZE)),
    MAX_PAGE_SIZE,
  );
  const order = requestedOrder ?? "newest";
  const historyOptions = { noMerges, firstParent };

  if (order === "oldest" || order === "author" || order === "day") {
    try {
      const full = await loadAllCommitsCached(directory, requestedBranch, historyOptions);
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

      if (order === "author") {
        const sorted = full.commits
          .slice()
          .sort(
            (a, b) =>
              AUTHOR_COLLATOR.compare(a.author, b.author) || b.timestamp - a.timestamp,
          );
        const page = sorted.slice(offset, offset + limit);
        const nextOffset = offset + page.length;
        return {
          commits: page,
          hasMore: nextOffset < sorted.length,
          nextOffset,
          error: null,
        };
      }

      const sorted = full.commits
        .slice()
        .sort((a, b) => b.timestamp - a.timestamp);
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
        ...historyFilterArgs(historyOptions),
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

type ScoredSearchMatch = {
  commit: GitCommit;
  score: number;
};

function emptySearch(offset: number, error: string | null = null, errorCode?: GitTreeErrorCode): SearchResult {
  return {
    commits: [],
    hasMore: false,
    nextOffset: offset,
    error,
    ...(errorCode ? { errorCode } : {}),
  };
}

function parseSearchBound(value: string | null | undefined, endOfDay: boolean): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const relative = /^(\d+)([hdw])$/i.exec(trimmed);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = (relative[2] ?? "d").toLowerCase();
    const seconds = unit === "h" ? 3600 : unit === "d" ? 86400 : 604800;
    return Math.floor(Date.now() / 1000) - amount * seconds;
  }
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = Date.parse(dateOnly ? `${trimmed}T00:00:00Z` : trimmed);
  if (!Number.isFinite(parsed)) return null;
  return Math.floor(parsed / 1000) + (dateOnly && endOfDay ? 86399 : 0);
}

function escapePathspecGlob(value: string): string {
  return value.replace(/([\\*?[\]])/g, "\\$1");
}

export function buildCommitSearchPathspecs(paths: string[]): string[] {
  return paths
    .map((path) => path.trim())
    .filter((path) => path.length > 0)
    .map((path) => `:(icase)*${escapePathspecGlob(path)}*`);
}

export function commitMatchesSearchFilters(
  commit: GitCommit,
  filters: GitCommitSearchFilters,
  afterTimestamp: number | null,
  beforeTimestamp: number | null,
): boolean {
  const haystack = `${commit.hash} ${commit.fullHash} ${commit.subject} ${commit.body} ${commit.refs.join(" ")}`.toLowerCase();
  const text = filters.text.map((token) => token.toLowerCase()).filter(Boolean);
  const exclude = filters.exclude.map((token) => token.toLowerCase()).filter(Boolean);
  if (text.some((token) => !haystack.includes(token))) return false;
  if (exclude.some((token) => haystack.includes(token))) return false;
  const authors = filters.authors.map((author) => author.toLowerCase()).filter(Boolean);
  if (authors.length > 0) {
    const author = commit.author.toLowerCase();
    if (!authors.some((candidate) => author.includes(candidate))) return false;
  }
  if (filters.merge === "only" && commit.parents.length <= 1) return false;
  if (filters.merge === "exclude" && commit.parents.length > 1) return false;
  if (afterTimestamp !== null && commit.timestamp < afterTimestamp) return false;
  if (beforeTimestamp !== null && commit.timestamp > beforeTimestamp) return false;
  return true;
}

function scoreSearchMatch(commit: GitCommit, textTokens: string[]): number {
  let score = 0;
  const subject = commit.subject.toLowerCase();
  const rest = `${commit.body} ${commit.refs.join(" ")}`.toLowerCase();
  for (const token of textTokens) {
    if (commit.fullHash.startsWith(token) || commit.hash.startsWith(token)) score += 100;
    if (subject.includes(token)) score += 20;
    if (rest.includes(token)) score += 5;
  }
  return score;
}

async function resolveSearchRefs(
  directory: string,
  branches: string[] | undefined,
  requestedBranch?: string,
): Promise<{ refs: string[]; empty: boolean }> {
  if (branches && branches.length > 0) {
    const refs: string[] = [];
    for (const branch of branches) {
      try {
        const oid = (
          await git(directory, [
            "rev-parse",
            "--verify",
            "--quiet",
            `refs/heads/${branch}^{commit}`,
          ])
        ).trim();
        if (oid) refs.push(`refs/heads/${branch}`);
      } catch {
        // Branch does not exist; ignore it.
      }
    }
    return { refs, empty: refs.length === 0 };
  }
  return { refs: await resolveLogRefs(directory, requestedBranch), empty: false };
}

function legacySearchFilters(query: string): GitCommitSearchFilters {
  return {
    text: query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean),
    exclude: [],
    authors: [],
    paths: [],
    branches: [],
    after: null,
    before: null,
    merge: "any",
  };
}

export async function searchGitCommits({
  directory,
  branch: requestedBranch,
  branches: requestedBranches,
  query,
  filters: requestedFilters,
  offset: requestedOffset,
  limit: requestedLimit,
}: RpcInput<typeof gitTreeSearchRpc>): Promise<SearchResult> {
  const offset = Math.max(0, Math.floor(requestedOffset ?? 0));
  const limit = Math.min(
    Math.max(1, Math.floor(requestedLimit ?? DEFAULT_SEARCH_LIMIT)),
    MAX_SEARCH_LIMIT,
  );
  const filters: GitCommitSearchFilters =
    requestedFilters ??
    legacySearchFilters(query ?? "");
  const textTokens = filters.text.map((token) => token.toLowerCase()).filter(Boolean);
  const hasCriteria =
    textTokens.length > 0 ||
    filters.exclude.length > 0 ||
    filters.authors.length > 0 ||
    filters.paths.length > 0 ||
    filters.branches.length > 0 ||
    filters.after !== null ||
    filters.before !== null ||
    filters.merge !== "any";
  if (!hasCriteria) {
    return { commits: [], hasMore: false, nextOffset: offset, error: null };
  }

  const afterTimestamp = parseSearchBound(filters.after, false);
  const beforeTimestamp = parseSearchBound(filters.before, true);
  const pathspecs = buildCommitSearchPathspecs(filters.paths);

  let refs: string[];
  let emptyRefs = false;
  try {
    const branchFilters =
      requestedBranches && requestedBranches.length > 0
        ? requestedBranches
        : filters.branches;
    const selection = await resolveSearchRefs(
      directory,
      branchFilters.length > 0 ? branchFilters : undefined,
      requestedBranch,
    );
    refs = selection.refs;
    emptyRefs = selection.empty;
  } catch (error) {
    return emptySearch(offset, errorMessage(error));
  }
  if (emptyRefs) return emptySearch(offset);

  return new Promise<SearchResult>((resolve) => {
    const args = [
      "-C",
      directory,
      ...commitLogArgs(),
      ...refs,
      ...(pathspecs.length > 0 ? ["--", ...pathspecs] : []),
    ];
    const child = spawn("git", args, {
      env: {
        ...process.env,
        LC_ALL: "C",
        GIT_OPTIONAL_LOCKS: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const decoder = new StringDecoder("utf8");
    const matches: ScoredSearchMatch[] = [];
    let buffer = "";
    let stderr = "";
    let settled = false;

    const finish = (error: string | null, errorCode?: GitTreeErrorCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!child.killed) child.kill();
      const sorted = matches.slice().sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.commit.timestamp - a.commit.timestamp;
      });
      const page = sorted.slice(offset, offset + limit);
      resolve({
        commits: page.map((entry) => entry.commit),
        hasMore: offset + page.length < sorted.length,
        nextOffset: offset + page.length,
        error,
        ...(errorCode ? { errorCode } : {}),
      });
    };

    const timer = setTimeout(() => {
      finish(null, "searchTimeout");
    }, SEARCH_TIMEOUT_MS);

    const processRecord = (record: string) => {
      if (settled) return;
      const commit = parseLogLine(record);
      if (!commit) return;
      if (!commitMatchesSearchFilters(commit, filters, afterTimestamp, beforeTimestamp)) return;
      if (matches.length >= MAX_SEARCH_MATCHES) {
        finish(null);
        return;
      }
      matches.push({ commit, score: scoreSearchMatch(commit, textTokens) });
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

export function classifyReflogAction(action: string): GitReflogKind {
  if (/^commit\b/.test(action)) return "commit";
  if (/^checkout:/.test(action)) return "checkout";
  if (/^reset:/.test(action)) return "reset";
  if (/^rebase\b/.test(action)) return "rebase";
  if (/^merge\b/.test(action)) return "merge";
  if (/^pull\b/.test(action)) return "pull";
  if (/^branch:/.test(action)) return "branch";
  return "other";
}

export function parseReflogOutput(raw: string): GitReflogEntry[] {
  const entries: GitReflogEntry[] = [];
  for (const record of raw.split("\x00")) {
    if (!record.includes("\x1f")) continue;
    const [fullHash = "", hash = "", selector = "", action = "", subject = "", actor = ""] =
      record.split("\x1f");
    if (!fullHash || !selector) continue;
    const match = /^(.*)@\{(\d+)\}$/.exec(selector);
    if (!match) continue;
    const fullRef = match[1] ?? "";
    if (fullRef !== "HEAD" && !fullRef.startsWith("refs/heads/")) continue;
    const timestamp = Number.parseInt(match[2] ?? "", 10);
    if (!Number.isFinite(timestamp)) continue;
    entries.push({
      fullHash,
      hash,
      ref: fullRef === "HEAD" ? "HEAD" : fullRef.slice("refs/heads/".length),
      fullRef,
      action,
      kind: classifyReflogAction(action),
      subject,
      actor,
      timestamp,
    });
  }
  return entries;
}

function emptyReflog(offset: number, error: string | null = null): ReflogPage {
  return { entries: [], hasMore: false, nextOffset: offset, error };
}

export async function loadGitReflog({
  directory,
  ref: requestedRef,
  filters,
  offset: requestedOffset,
  limit: requestedLimit,
}: RpcInput<typeof gitTreeReflogRpc>): Promise<ReflogPage> {
  const offset = Math.max(0, Math.floor(requestedOffset ?? 0));
  const limit = Math.min(
    Math.max(1, Math.floor(requestedLimit ?? DEFAULT_REFLOG_LIMIT)),
    MAX_REFLOG_LIMIT,
  );
  try {
    const raw = await git(directory, [
      "reflog",
      "show",
      "--all",
      "--date=unix",
      "-z",
      REFLOG_FORMAT,
    ]);
    const entries = parseReflogOutput(raw)
      .filter(
        (entry) => !requestedRef || entry.ref === requestedRef || entry.fullRef === requestedRef,
      )
      .filter((entry) => !filters || matchesReflogSearch(entry, filters))
      .sort((a, b) => b.timestamp - a.timestamp);
    const page = entries.slice(offset, offset + limit);
    const nextOffset = offset + page.length;
    return {
      entries: page,
      hasMore: nextOffset < entries.length,
      nextOffset,
      error: null,
    };
  } catch (error) {
    const message = errorMessage(error);
    if (/not a git repository/i.test(message)) return emptyReflog(offset);
    return emptyReflog(offset, message);
  }
}

function scanDanglingCommits(directory: string): Promise<DanglingScan> {
  return new Promise((resolve) => {
    const child = spawn("git", ["-C", directory, "fsck", "--dangling", "--no-progress"], {
      env: {
        ...process.env,
        LC_ALL: "C",
        GIT_OPTIONAL_LOCKS: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const decoder = new StringDecoder("utf8");
    const hashes: string[] = [];
    let truncated = false;
    let buffer = "";
    let stderr = "";
    let settled = false;

    const finish = (error: string | null, errorCode?: GitTreeErrorCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!child.killed) child.kill();
      resolve({ hashes, truncated, error, ...(errorCode ? { errorCode } : {}) });
    };

    const timer = setTimeout(() => {
      finish(null, "rescueScanTimeout");
    }, RESCUE_TIMEOUT_MS);

    const processLine = (rawLine: string) => {
      const match = /^dangling commit ([0-9a-f]{40,64})$/.exec(rawLine.trim());
      if (!match) return;
      const hash = match[1] ?? "";
      if (!hash) return;
      if (hashes.length >= MAX_RESCUE_HASHES) {
        truncated = true;
        return;
      }
      if (!hashes.includes(hash)) hashes.push(hash);
    };

    child.stdout.on("data", (chunk: Buffer) => {
      if (settled) return;
      buffer += decoder.write(chunk);
      let boundary = buffer.indexOf("\n");
      while (boundary !== -1) {
        processLine(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 1);
        boundary = buffer.indexOf("\n");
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
      if (buffer.length > 0) processLine(buffer);
      if (code === 0) {
        finish(null);
        return;
      }
      const message = stderr.trim();
      if (/not a git repository/i.test(message)) {
        finish(null);
        return;
      }
      finish(message || `git fsck exited with code ${code ?? "unknown"}`);
    });
  });
}

function parseRescueOutput(raw: string): GitRescueCommit[] {
  const commits: GitRescueCommit[] = [];
  for (const record of raw.split("\x00")) {
    if (!record.includes("\x1f")) continue;
    const [fullHash = "", hash = "", author = "", date = "", timestampRaw = "", subject = ""] =
      record.split("\x1f");
    const timestamp = Number.parseInt(timestampRaw, 10);
    if (!fullHash || !Number.isFinite(timestamp)) continue;
    commits.push({ fullHash, hash, subject, author, date, timestamp });
  }
  return commits;
}

async function loadRescueMetadata(
  directory: string,
  hashes: string[],
): Promise<GitRescueCommit[]> {
  const commits: GitRescueCommit[] = [];
  for (let index = 0; index < hashes.length; index += RESCUE_METADATA_CHUNK) {
    const chunk = hashes.slice(index, index + RESCUE_METADATA_CHUNK);
    const raw = await git(directory, [
      "log",
      "--no-walk=unsorted",
      "--date=relative",
      "-z",
      RESCUE_FORMAT,
      ...chunk,
    ]);
    commits.push(...parseRescueOutput(raw));
  }
  return commits;
}

export async function loadGitRescue({
  directory,
  limit: requestedLimit,
}: RpcInput<typeof gitTreeRescueRpc>): Promise<RescueResult> {
  const limit = Math.min(
    Math.max(1, Math.floor(requestedLimit ?? DEFAULT_RESCUE_LIMIT)),
    MAX_RESCUE_LIMIT,
  );
  try {
    const scan = await scanDanglingCommits(directory);
    if (scan.error || scan.errorCode) {
      return {
        commits: [],
        truncated: false,
        error: scan.error,
        ...(scan.errorCode ? { errorCode: scan.errorCode } : {}),
      };
    }
    const commits = await loadRescueMetadata(directory, scan.hashes);
    const sorted = commits.slice().sort((a, b) => b.timestamp - a.timestamp);
    const limited = sorted.slice(0, limit);
    return {
      commits: limited,
      truncated: scan.truncated || sorted.length > limit,
      error: null,
    };
  } catch (error) {
    const message = errorMessage(error);
    if (/not a git repository/i.test(message)) {
      return { commits: [], truncated: false, error: null };
    }
    return { commits: [], truncated: false, error: message };
  }
}
