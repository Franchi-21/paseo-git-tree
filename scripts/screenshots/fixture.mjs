import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const AUTHORS = {
  ana: { name: "Ana Pérez", email: "ana@example.com" },
  luis: { name: "Luis Gómez", email: "luis@example.com" },
  sofia: { name: "Sofía Martínez", email: "sofia@example.com" },
  mateo: { name: "Mateo Ruiz", email: "mateo@example.com" },
};

const MESSAGES = {
  en: {
    m1: "chore: initialize project base",
    m2: "chore: configure development tooling",
    m3: "feat(auth): create user session",
    m4: "docs: document project architecture",
    m5: "test(auth): cover token refresh",
    d1: "feat(checkout): create shopping cart",
    d2: "feat(payments): integrate payment gateway",
    d3: "fix(payments): validate webhook signature",
    d4: "feat(checkout): add discount coupons",
    d5: "refactor(checkout): split tax calculation",
    d6: "docs(payments): document payment flow",
    d7: "test(payments): cover payment retries",
    p1: "feat(payments): add bank transfer payment",
    p2: "fix(payments): handle provider rejection",
    p3: "feat(payments): log failed retries",
    p4: "test(payments): validate currency conversion",
    p5: "docs(payments): explain reconciliation",
    u1: "feat(ui): add dark theme",
    u2: "fix(ui): adjust color contrast",
    u3: "test(ui): verify system theme",
    h1: "fix(auth): renew expired tokens",
    h2: "test(auth): add expired session case",
    g1: "refactor(payments): simplify error handling",
    g2: "fix(checkout): validate duplicate coupon",
    g3: "docs: update payments guide",
    n1: "feat(notifications): send payment confirmation",
    n2: "feat(notifications): add cart reminder",
    n2Body:
      "Adds a scheduled reminder for carts with pending payment.\nReminder copy follows the active UI language.",
    mergePayments: "Merge branch 'feature/payments' into develop",
    mergeDark: "Merge branch 'feature/dark-mode' into develop",
    mergeHotfix: "Merge branch 'hotfix/auth-expiry' into main",
    dangling1: "wip(checkout): abandoned checkout prototype",
    dangling2: "fix(payments): discarded manual retry",
  },
  es: {
    m1: "chore: inicializar proyecto base",
    m2: "chore: configurar herramientas de desarrollo",
    m3: "feat(auth): crear sesión de usuario",
    m4: "docs: documentar arquitectura del proyecto",
    m5: "test(auth): cubrir renovación de tokens",
    d1: "feat(checkout): crear carrito de compras",
    d2: "feat(payments): integrar pasarela de pagos",
    d3: "fix(payments): validar firma del webhook",
    d4: "feat(checkout): agregar cupones de descuento",
    d5: "refactor(checkout): separar cálculo de impuestos",
    d6: "docs(payments): documentar flujo de pagos",
    d7: "test(payments): cubrir reintentos de pago",
    p1: "feat(payments): agregar pago con transferencia",
    p2: "fix(payments): manejar rechazo del proveedor",
    p3: "feat(payments): registrar reintentos fallidos",
    p4: "test(payments): validar conversión de moneda",
    p5: "docs(payments): explicar conciliación",
    u1: "feat(ui): agregar tema oscuro",
    u2: "fix(ui): ajustar contraste de colores",
    u3: "test(ui): verificar tema del sistema",
    h1: "fix(auth): renovar tokens expirados",
    h2: "test(auth): agregar caso de sesión vencida",
    g1: "refactor(payments): simplificar manejo de errores",
    g2: "fix(checkout): validar cupón duplicado",
    g3: "docs: actualizar guía de pagos",
    n1: "feat(notifications): enviar confirmación de pago",
    n2: "feat(notifications): agregar recordatorio de carrito",
    n2Body:
      "Agrega un recordatorio programado para carritos con pago pendiente.\nEl texto del recordatorio sigue el idioma activo de la interfaz.",
    mergePayments: "Merge branch 'feature/payments' into develop",
    mergeDark: "Merge branch 'feature/dark-mode' into develop",
    mergeHotfix: "Merge branch 'hotfix/auth-expiry' into main",
    dangling1: "wip(checkout): prototipo de checkout abandonado",
    dangling2: "fix(payments): reintento manual descartado",
  },
};

export const SCREENSHOT_COPY = {
  en: {
    workspaceTitle: "Payments review",
    searchQuery: "payments author:ana path:src/payments is:no-merge",
    day: "By day",
    noMerges: "No merges",
    newest: "Newest first",
    rescue: "Rescue",
    reflogRef: "HEAD",
    reflogKind: "Reset",
    scan: "Scan for orphan commits",
  },
  es: {
    workspaceTitle: "Revisión de pagos",
    searchQuery: "payments author:ana path:src/payments is:no-merge",
    day: "Por día",
    noMerges: "Sin merges",
    newest: "Nuevos primero",
    rescue: "Rescate",
    reflogRef: "HEAD",
    reflogKind: "Reset",
    scan: "Buscar commits huérfanos",
  },
};

function git(cwd, args, env = {}, allowFailure = false) {
  try {
    return execFileSync("git", ["-C", cwd, "-c", "commit.gpgsign=false", ...args], {
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    if (allowFailure) return "";
    const stderr = error.stderr ? String(error.stderr) : "";
    throw new Error(`git ${args.join(" ")} failed: ${stderr || error.message}`);
  }
}

function localDateTime(daysAgo, hour, minute = 0) {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return date;
}

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60_000);
}

function dateEnv(author, date) {
  const iso = date.toISOString();
  return {
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: author.name,
    GIT_COMMITTER_EMAIL: author.email,
    GIT_AUTHOR_DATE: iso,
    GIT_COMMITTER_DATE: iso,
  };
}

export function createFixtureRepo({ rootDir, language }) {
  const messages = MESSAGES[language];
  if (!messages) throw new Error(`Unsupported screenshot language: ${language}`);
  const repoDir = path.join(rootDir, "fixture");
  const remoteDir = path.join(rootDir, "remote.git");
  fs.mkdirSync(repoDir, { recursive: true });

  let fileCounter = 0;
  const commit = ({ author = AUTHORS.ana, date, message, body, files }) => {
    for (const file of files) {
      const fullPath = path.join(repoDir, file);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fileCounter += 1;
      fs.appendFileSync(fullPath, `// revision ${fileCounter}\n`);
      git(repoDir, ["add", "--", file]);
    }
    const args = ["commit", "-q", "-m", message];
    if (body) args.push("-m", body);
    git(repoDir, args, dateEnv(author, date));
  };

  git(repoDir, ["init", "-q", "-b", "main"]);
  git(repoDir, ["config", "user.name", AUTHORS.ana.name]);
  git(repoDir, ["config", "user.email", AUTHORS.ana.email]);
  git(repoDir, ["config", "advice.detachedHead", "false"]);

  const finish = (subject, seed) => {
    const fullPath = path.join(repoDir, subject);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.appendFileSync(fullPath, `${seed}\n`);
  };

  // main: initial history and release tag.
  finish("README.md", "# tienda-online\n");
  commit({
    author: AUTHORS.ana,
    date: localDateTime(15, 10),
    message: messages.m1,
    files: ["README.md"],
  });
  commit({
    author: AUTHORS.luis,
    date: localDateTime(14, 11, 30),
    message: messages.m2,
    files: ["package.json"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(13, 15),
    message: messages.m3,
    files: ["src/auth/session.ts"],
  });
  commit({
    author: AUTHORS.sofia,
    date: localDateTime(12, 12),
    message: messages.m4,
    files: ["docs/architecture.md"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(11, 16, 30),
    message: messages.m5,
    files: ["src/auth/tokens.ts", "tests/auth.test.ts"],
  });
  git(repoDir, ["tag", "v1.0.0"]);

  // develop: checkout, payments, and test work.
  git(repoDir, ["checkout", "-q", "-b", "develop"]);
  commit({
    author: AUTHORS.luis,
    date: localDateTime(10, 9, 30),
    message: messages.d1,
    files: ["src/checkout/cart.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(9, 11),
    message: messages.d2,
    files: ["src/payments/gateway.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(9, 15, 30),
    message: messages.d3,
    files: ["src/payments/webhook.ts"],
  });
  commit({
    author: AUTHORS.sofia,
    date: localDateTime(8, 10, 15),
    message: messages.d4,
    files: ["src/checkout/coupons.ts"],
  });
  commit({
    author: AUTHORS.luis,
    date: localDateTime(7, 13, 45),
    message: messages.d5,
    files: ["src/checkout/cart.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(6, 16),
    message: messages.d6,
    files: ["docs/payments.md"],
  });
  commit({
    author: AUTHORS.sofia,
    date: localDateTime(6, 18, 30),
    message: messages.d7,
    files: ["tests/payments.test.ts"],
  });

  // feature/payments: parallel work merged into develop.
  git(repoDir, ["checkout", "-q", "-b", "feature/payments"]);
  commit({
    author: AUTHORS.ana,
    date: localDateTime(5, 10),
    message: messages.p1,
    files: ["src/payments/gateway.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(5, 14, 30),
    message: messages.p2,
    files: ["src/payments/webhook.ts"],
  });
  commit({
    author: AUTHORS.luis,
    date: localDateTime(4, 11),
    message: messages.p3,
    files: ["src/payments/refund.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(4, 16),
    message: messages.p4,
    files: ["tests/payments.test.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(3, 9, 30),
    message: messages.p5,
    files: ["docs/payments.md"],
  });

  // feature/dark-mode: parallel UI work.
  git(repoDir, ["checkout", "-q", "-b", "feature/dark-mode", "develop~5"]);
  commit({
    author: AUTHORS.sofia,
    date: localDateTime(5, 11),
    message: messages.u1,
    files: ["src/ui/theme.ts"],
  });
  commit({
    author: AUTHORS.sofia,
    date: localDateTime(4, 12, 30),
    message: messages.u2,
    files: ["src/ui/colors.ts"],
  });
  commit({
    author: AUTHORS.luis,
    date: localDateTime(4, 17),
    message: messages.u3,
    files: ["tests/ui.test.ts"],
  });

  // Merge both feature branches into develop.
  git(repoDir, ["checkout", "-q", "develop"]);
  git(
    repoDir,
    ["merge", "--no-ff", "-q", "-m", messages.mergePayments, "feature/payments"],
    dateEnv(AUTHORS.ana, localDateTime(2, 10, 30)),
  );
  git(
    repoDir,
    ["merge", "--no-ff", "-q", "-m", messages.mergeDark, "feature/dark-mode"],
    dateEnv(AUTHORS.sofia, localDateTime(2, 14)),
  );
  commit({
    author: AUTHORS.ana,
    date: localDateTime(1, 12),
    message: messages.g1,
    files: ["src/payments/refund.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: localDateTime(1, 15, 30),
    message: messages.g2,
    files: ["src/checkout/coupons.ts"],
  });
  commit({
    author: AUTHORS.sofia,
    date: localDateTime(1, 18),
    message: messages.g3,
    files: ["docs/payments.md"],
  });
  git(repoDir, ["tag", "v1.1.0"]);

  // hotfix/auth-expiry: branched from the initial release, merged into main.
  git(repoDir, ["checkout", "-q", "-b", "hotfix/auth-expiry", "v1.0.0"]);
  commit({
    author: AUTHORS.luis,
    date: localDateTime(3, 12),
    message: messages.h1,
    files: ["src/auth/tokens.ts"],
  });
  commit({
    author: AUTHORS.luis,
    date: localDateTime(2, 16, 30),
    message: messages.h2,
    files: ["tests/auth.test.ts"],
  });
  git(repoDir, ["checkout", "-q", "main"]);
  git(
    repoDir,
    ["merge", "--no-ff", "-q", "-m", messages.mergeHotfix, "hotfix/auth-expiry"],
    dateEnv(AUTHORS.luis, localDateTime(1, 10)),
  );

  // feature/notifications: unmerged branch with recent commits.
  git(repoDir, ["checkout", "-q", "-b", "feature/notifications", "develop"]);
  commit({
    author: AUTHORS.ana,
    date: minutesAgo(180),
    message: messages.n1,
    files: ["src/notifications/email.ts"],
  });
  commit({
    author: AUTHORS.ana,
    date: minutesAgo(60),
    message: messages.n2,
    body: messages.n2Body,
    files: ["src/notifications/reminder.ts"],
  });

  // Back to develop so HEAD points at the main integration branch.
  git(repoDir, ["checkout", "-q", "develop"]);

  // Publish branches and tags to a local remote so upstream metadata is populated.
  fs.mkdirSync(remoteDir, { recursive: true });
  git(remoteDir, ["init", "-q", "--bare"]);
  git(repoDir, ["remote", "add", "origin", remoteDir]);
  git(repoDir, [
    "push",
    "-q",
    "-u",
    "origin",
    "main",
    "develop",
    "feature/payments",
    "feature/dark-mode",
    "hotfix/auth-expiry",
    "feature/notifications",
  ]);
  git(repoDir, ["push", "-q", "origin", "--tags"]);

  // Add checkout and reset reflog entries on a scratch branch, then delete it.
  git(repoDir, ["checkout", "-q", "-b", "experiment/legacy-checkout", "develop"]);
  git(repoDir, ["reset", "--hard", "-q", "HEAD~2"]);
  git(repoDir, ["reset", "--hard", "-q", "ORIG_HEAD"]);
  git(repoDir, ["checkout", "-q", "develop"]);
  git(repoDir, ["branch", "-q", "-D", "experiment/legacy-checkout"]);

  // Create dangling commits for the orphan commit scan.
  const tree = git(repoDir, ["rev-parse", "HEAD^{tree}"]);
  const danglingParent = git(repoDir, ["rev-parse", "HEAD"]);
  git(
    repoDir,
    ["commit-tree", tree, "-p", danglingParent, "-m", messages.dangling1],
    dateEnv(AUTHORS.mateo, minutesAgo(300)),
  );
  git(
    repoDir,
    ["commit-tree", tree, "-p", danglingParent, "-m", messages.dangling2],
    dateEnv(AUTHORS.mateo, minutesAgo(260)),
  );

  // Leave a small working-tree change so the Changes card shows real status.
  fs.appendFileSync(path.join(repoDir, "src/payments/webhook.ts"), "// pending validation\n");
  fs.appendFileSync(path.join(repoDir, "src/checkout/cart.ts"), "// pending coupon preview\n");
  fs.mkdirSync(path.join(repoDir, "src/notifications"), { recursive: true });
  fs.writeFileSync(
    path.join(repoDir, "src/notifications/channels.ts"),
    "export const channels = ['email', 'push'];\n",
  );

  return { repoDir, remoteDir };
}
