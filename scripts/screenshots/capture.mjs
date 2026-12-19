import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createFixtureRepo, SCREENSHOT_COPY } from "./fixture.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "../..");
const ASSETS_DIR = path.join(REPO_ROOT, "assets");
const LANGUAGES = ["en", "es"];
const WORKSPACE_PATH = "/srv/tienda-online";
const VIEWPORT = { width: 1782, height: 990 };

function log(message) {
  process.stdout.write(`[screenshots] ${message}\n`);
}

function findPaseoCli() {
  if (process.env.PASEO_CLI) return process.env.PASEO_CLI;
  const which = spawnSync("which", ["paseo"], { encoding: "utf8" });
  const candidate = which.status === 0 ? which.stdout.trim() : "";
  if (candidate) {
    let resolved = candidate;
    try {
      resolved = fs.realpathSync(candidate);
    } catch {
      // Keep the original command.
    }
    if (!candidate.endsWith(".AppImage") && !resolved.endsWith(".AppImage")) {
      return candidate;
    }
  }

  // Packaged Linux AppImage: use the mounted CLI wrapper of the running app.
  let procEntries = [];
  try {
    procEntries = fs.readdirSync("/proc");
  } catch {
    procEntries = [];
  }
  for (const entry of procEntries) {
    if (!/^\d+$/.test(entry)) continue;
    let exe = "";
    try {
      exe = fs.readlinkSync(`/proc/${entry}/exe`);
    } catch {
      continue;
    }
    const match = /^(\/tmp\/\.mount_Paseo[^/]+)\/Paseo(?:\.bin)?$/.exec(exe);
    if (!match) continue;
    const wrapper = path.join(match[1], "resources/bin/paseo");
    if (fs.existsSync(wrapper)) return wrapper;
  }

  throw new Error(
    "Could not find a Paseo CLI that can run `daemon run`. Set PASEO_CLI to the resources/bin/paseo wrapper.",
  );
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a local port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function useMountNamespace() {
  if (process.platform !== "linux") return false;
  const probe = spawnSync("unshare", ["-rm", "true"], { encoding: "utf8" });
  return probe.status === 0;
}

function writeLauncherScript(targetPath) {
  const script = `#!/usr/bin/env bash
set -euo pipefail

if [ "\${SCREENSHOT_USE_MOUNT:-0}" = "1" ]; then
  mount -t tmpfs tmpfs /srv
  mkdir -p "$SCREENSHOT_WORKSPACE_PATH"
  mount --bind "$SCREENSHOT_FIXTURE_DIR" "$SCREENSHOT_WORKSPACE_PATH"
fi

export PASEO_HOME="$SCREENSHOT_HOME"
"$SCREENSHOT_CLI" daemon run >"$SCREENSHOT_DAEMON_LOG" 2>&1 &
daemon_pid=$!

cleanup() {
  kill "$daemon_pid" 2>/dev/null || true
  wait "$daemon_pid" 2>/dev/null || true
}
trap cleanup TERM INT EXIT

health=0
for _ in $(seq 1 80); do
  if curl -sf "http://127.0.0.1:$SCREENSHOT_PORT/api/health" >/dev/null 2>&1; then
    health=1
    break
  fi
  if ! kill -0 "$daemon_pid" 2>/dev/null; then
    echo "Paseo daemon exited before becoming healthy" >&2
    tail -n 60 "$SCREENSHOT_DAEMON_LOG" >&2 || true
    exit 1
  fi
  sleep 0.25
done

if [ "$health" != "1" ]; then
  echo "Paseo daemon did not become healthy" >&2
  tail -n 60 "$SCREENSHOT_DAEMON_LOG" >&2 || true
  exit 1
fi

"$SCREENSHOT_CLI" plugin install "$SCREENSHOT_PLUGIN_DIR" --id git-tree >"$SCREENSHOT_PLUGIN_LOG" 2>&1

running=0
for _ in $(seq 1 80); do
  if "$SCREENSHOT_CLI" plugin ls 2>/dev/null | grep -Eq '^git-tree[[:space:]]+running'; then
    running=1
    break
  fi
  sleep 0.25
done

if [ "$running" != "1" ]; then
  echo "git-tree plugin did not reach running state" >&2
  cat "$SCREENSHOT_PLUGIN_LOG" >&2 || true
  exit 1
fi

"$SCREENSHOT_CLI" workspace create \\
  --isolation local \\
  --path "$SCREENSHOT_WORKSPACE_PATH" \\
  --title "$SCREENSHOT_WORKSPACE_TITLE" \\
  --json >"$SCREENSHOT_WORKSPACE_JSON" 2>"$SCREENSHOT_WORKSPACE_JSON_ERR"

printf 'ready\\n' >"$SCREENSHOT_READY"
wait "$daemon_pid"
`;
  fs.writeFileSync(targetPath, script, { mode: 0o700 });
}

async function waitForFile(filePath, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(filePath)) return;
    if (child.exitCode !== null) {
      throw new Error(`Screenshot daemon launcher exited with code ${child.exitCode}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out waiting for ${filePath}`);
}

function signalProcessesForHome(homeDir, signal) {
  let pids = [];
  try {
    pids = fs.readdirSync("/proc").filter((entry) => /^\d+$/.test(entry));
  } catch {
    return;
  }
  const needle = `PASEO_HOME=${homeDir}`;
  for (const pid of pids) {
    if (Number(pid) === process.pid) continue;
    try {
      const environ = fs.readFileSync(`/proc/${pid}/environ`, "utf8");
      if (environ.split("\0").includes(needle)) {
        process.kill(Number(pid), signal);
      }
    } catch {
      // Process disappeared or is not readable; ignore.
    }
  }
}

async function waitForPortFree(port, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const free = await new Promise((resolve) => {
      const server = net.createServer();
      server.once("error", () => resolve(false));
      server.listen(port, "127.0.0.1", () => {
        server.close(() => resolve(true));
      });
    });
    if (free) return true;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

async function stopProcessTree(child, homeDir, port) {
  if (child && child.exitCode === null) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {
        // Ignore.
      }
    }
  }
  signalProcessesForHome(homeDir, "SIGTERM");
  if (child && child.exitCode === null) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  signalProcessesForHome(homeDir, "SIGKILL");
  const released = await waitForPortFree(port);
  if (!released) log(`warning: port ${port} still busy after shutdown`);
  if (child && child.exitCode === null) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // Ignore.
    }
  }
}

function assertSanitized(text, context) {
  const forbidden = [
    [context.tempRoot, "temporary screenshot directory"],
    [os.homedir(), "home directory"],
    [os.userInfo().username, "system username"],
  ];
  for (const [needle, label] of forbidden) {
    if (needle && needle.length > 2 && text.includes(needle)) {
      throw new Error(`Screenshot text contains ${label}: ${needle}`);
    }
  }
  if (/\/tmp\/|\/home\/|\/Users\//.test(text)) {
    throw new Error("Screenshot text contains a local filesystem path");
  }
}

async function saveScreenshot(page, name, language, context) {
  await page.mouse.move(VIEWPORT.width - 12, VIEWPORT.height - 12);
  await page.waitForTimeout(300);
  const text = await page.locator("body").innerText();
  assertSanitized(text, context);
  const outputPath = path.join(ASSETS_DIR, `screenshot-${name}-${language}.png`);
  await page.screenshot({ path: outputPath });
  log(`saved ${path.relative(REPO_ROOT, outputPath)}`);
}

async function captureLanguage({ language, browser, cli, tempRoot, useMount }) {
  const copy = SCREENSHOT_COPY[language];
  const isSpanish = language === "es";
  const runRoot = path.join(tempRoot, language);
  fs.mkdirSync(runRoot, { recursive: true });
  const { repoDir } = createFixtureRepo({ rootDir: runRoot, language });

  const homeDir = path.join(runRoot, "home");
  fs.mkdirSync(homeDir, { recursive: true });
  const port = await getFreePort();
  fs.writeFileSync(
    path.join(homeDir, "config.json"),
    `${JSON.stringify(
      {
        version: 1,
        daemon: { listen: `127.0.0.1:${port}`, relay: { enabled: false } },
        pluginsEnabled: true,
        features: { webUi: { enabled: true } },
      },
      null,
      2,
    )}\n`,
  );

  const launcherPath = path.join(runRoot, "launch-daemon.sh");
  writeLauncherScript(launcherPath);
  const env = {
    ...process.env,
    SCREENSHOT_USE_MOUNT: useMount ? "1" : "0",
    SCREENSHOT_CLI: cli,
    SCREENSHOT_PLUGIN_DIR: REPO_ROOT,
    SCREENSHOT_FIXTURE_DIR: repoDir,
    SCREENSHOT_WORKSPACE_PATH: WORKSPACE_PATH,
    SCREENSHOT_WORKSPACE_TITLE: copy.workspaceTitle,
    SCREENSHOT_HOME: homeDir,
    SCREENSHOT_PORT: String(port),
    SCREENSHOT_DAEMON_LOG: path.join(runRoot, "daemon.log"),
    SCREENSHOT_PLUGIN_LOG: path.join(runRoot, "plugin-install.log"),
    SCREENSHOT_WORKSPACE_JSON: path.join(runRoot, "workspace.json"),
    SCREENSHOT_WORKSPACE_JSON_ERR: path.join(runRoot, "workspace.err"),
    SCREENSHOT_READY: path.join(runRoot, "ready"),
  };

  let daemon = null;
  let browserContext = null;
  try {
    log(`starting isolated Paseo daemon for ${language} on 127.0.0.1:${port}`);
    const command = useMount ? "unshare" : "bash";
    const args = useMount ? ["-rm", "--", "bash", launcherPath] : [launcherPath];
    daemon = spawn(command, args, {
      detached: true,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let daemonStderr = "";
    daemon.stderr.on("data", (chunk) => {
      daemonStderr += chunk.toString();
    });
    try {
      await waitForFile(env.SCREENSHOT_READY, daemon, 40000);
    } catch (error) {
      const logs = [];
      for (const file of [env.SCREENSHOT_DAEMON_LOG, env.SCREENSHOT_PLUGIN_LOG, env.SCREENSHOT_WORKSPACE_JSON_ERR]) {
        if (fs.existsSync(file)) logs.push(`${file}:\n${fs.readFileSync(file, "utf8").slice(-2000)}`);
      }
      throw new Error(`${error.message}\n${daemonStderr}\n${logs.join("\n")}`);
    }
    log(`daemon ready for ${language}; launching browser`);

    browserContext = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      locale: isSpanish ? "es-AR" : "en-US",
      colorScheme: "dark",
    });
    const page = await browserContext.newPage();
    page.on("pageerror", (error) => {
      log(`[${language}] page error: ${error.message}`);
    });

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);

    const allowButton = page.getByRole("button", {
      name: isSpanish ? "Permitir" : "Allow",
      exact: true,
    });
    await allowButton.waitFor({ state: "visible", timeout: 15000 });
    await allowButton.click();
    await page.waitForTimeout(600);

    await page.getByRole("button", { name: copy.workspaceTitle, exact: true }).first().click();
    await page.waitForTimeout(1100);
    await page.mouse.click(VIEWPORT.width - 260, VIEWPORT.height - 50);
    await page.waitForTimeout(300);

    const sidebarToggle = page.locator('[data-testid="menu-button"]').first();
    if (await sidebarToggle.count()) {
      await sidebarToggle.click();
      await page.mouse.move(VIEWPORT.width - 12, VIEWPORT.height - 12);
      await page.waitForTimeout(500);
    }

    await page.keyboard.press("Control+k");
    await page.waitForTimeout(350);
    await page.keyboard.type("git");
    await page.waitForTimeout(450);
    const openGitTree = page.getByText(/open git tree|abrir árbol git/i).first();
    await openGitTree.waitFor({ state: "visible", timeout: 10000 });
    await openGitTree.click();

    await page
      .getByText(isSpanish ? "Historial" : "History", { exact: true })
      .first()
      .waitFor({ state: "visible", timeout: 25000 });
    await page
      .getByRole("button", { name: /^Commit / })
      .first()
      .waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(1400);

    const context = { tempRoot };

    // 1. Overview: graph, quick filters, selected commit details and changes.
    await saveScreenshot(page, "overview", language, context);

    // 2. Full-history search with operators, active filter chips and ranked results.
    const searchInput = page
      .getByLabel(
        isSpanish
          ? "Buscar commits por hash, mensaje, autor o rama"
          : "Search commits by hash, message, author, or branch",
      )
      .first();
    await searchInput.click();
    await searchInput.fill(copy.searchQuery);
    await page
      .getByText(isSpanish ? /commits encontrados/ : /commits found/)
      .first()
      .waitFor({ state: "visible", timeout: 10000 });
    await page.waitForTimeout(700);
    await saveScreenshot(page, "search", language, context);

    const clearSearch = page.getByRole("button", {
      name: isSpanish ? "Limpiar búsqueda de commits" : "Clear commit search",
      exact: true,
    });
    await clearSearch.click();
    await page.waitForTimeout(500);

    // 3. Day grouping combined with a quick filter.
    const sortButton = page.getByRole("button", {
      name: isSpanish ? "Ordenar historial de commits" : "Sort commit history",
      exact: true,
    });
    await sortButton.click();
    await page
      .getByRole("button", {
        name: isSpanish ? "Ordenar historial: Por día" : "Sort history: By day",
        exact: true,
      })
      .click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: copy.noMerges, exact: true }).click();
    await page.waitForTimeout(900);
    await saveScreenshot(page, "days", language, context);

    // Restore default history before the rescue view.
    await page.getByRole("button", { name: copy.noMerges, exact: true }).click();
    await page.waitForTimeout(500);
    await sortButton.click();
    await page
      .getByRole("button", {
        name: isSpanish
          ? "Ordenar historial: Nuevos primero"
          : "Sort history: Newest first",
        exact: true,
      })
      .click();
    await page.waitForTimeout(700);

    // 4. Rescue view: filtered reflog plus orphan commit scan.
    await page.getByRole("button", { name: copy.rescue, exact: true }).click();
    await page
      .getByText(isSpanish ? "Reflog y rescate" : "Reflog & rescue", { exact: true })
      .waitFor({ state: "visible", timeout: 10000 });
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: copy.reflogRef, exact: true }).click();
    await page.getByRole("button", { name: copy.reflogKind, exact: true }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: copy.scan, exact: true }).click();
    await page
      .getByText(isSpanish ? /Commits huérfanos encontrados/ : /Orphan commits found/)
      .first()
      .waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(500);
    await page
      .getByText(isSpanish ? /reintento manual descartado/ : /discarded manual retry/)
      .first()
      .scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await saveScreenshot(page, "rescue", language, context);
  } finally {
    if (browserContext) await browserContext.close().catch(() => {});
    await stopProcessTree(daemon, homeDir, port);
    if (process.env.KEEP_SCREENSHOT_TMP === "1") {
      log(`kept temporary files at ${runRoot}`);
    } else {
      fs.rmSync(runRoot, { recursive: true, force: true });
    }
  }
}

async function main() {
  if (!useMountNamespace()) {
    throw new Error(
      "This screenshot script needs Linux user namespaces (`unshare -rm`) to mount the fixture at /srv/tienda-online and keep local paths out of the screenshots.",
    );
  }
  const cli = findPaseoCli();
  const baseTmp = path.join(os.tmpdir(), "git-tree-screenshots");
  fs.mkdirSync(baseTmp, { recursive: true });
  const tempRoot = fs.mkdtempSync(path.join(baseTmp, "run-"));
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const language of LANGUAGES) {
      await captureLanguage({
        language,
        browser,
        cli,
        tempRoot,
        useMount: true,
      });
    }
  } finally {
    await browser.close().catch(() => {});
    if (process.env.KEEP_SCREENSHOT_TMP === "1") {
      log(`kept temporary files at ${tempRoot}`);
    } else {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  }
  log("done");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
