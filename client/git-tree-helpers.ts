import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import type { GitHistoryOrder, GitTreeErrorCode } from "../shared/git-tree";
import type { MessageKey, useGitTreeI18n } from "./i18n";

export type Theme = PluginWorkspacePanelProps["theme"];
export type Translate = ReturnType<typeof useGitTreeI18n>["t"];

export const COMMITS_PAGE_SIZE = 200;
export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_PAGE_SIZE = 50;
export const JUMP_HIGHLIGHT_MS = 2000;
export const HISTORY_ORDER_OPTIONS: GitHistoryOrder[] = ["newest", "oldest", "day", "author"];
export const ORDER_LABEL_KEYS: Record<GitHistoryOrder, MessageKey> = {
  newest: "orderNewest",
  oldest: "orderOldest",
  day: "orderDay",
  author: "orderAuthor",
};
export const LANGUAGE_OPTIONS = [
  "app",
  "ar",
  "en",
  "es",
  "fr",
  "ja",
  "ko",
  "pt-BR",
  "ru",
  "zh-CN",
] as const;

export type GitTreeBranch = {
  name: string;
  current: boolean;
  hash: string;
  upstream: string | null;
  subject: string;
};

export function localizeError(
  t: Translate,
  error: string | null | undefined,
  errorCode?: GitTreeErrorCode | null,
): string | null {
  if (errorCode === "historySortTimeout") return t("historySortTimeout");
  if (errorCode === "searchTimeout") return t("searchTimeout");
  if (errorCode === "rescueScanTimeout") return t("danglingTimeout");
  return error ?? null;
}

export function statusColor(code: string, theme: Theme): string {
  if (code.includes("D") || code.includes("U")) return theme.colors.statusDanger;
  if (code.includes("?")) return theme.colors.foregroundMuted;
  if (code.includes("A")) return theme.colors.statusSuccess;
  return theme.colors.statusWarning;
}

export function refBranchName(ref: string): string {
  return ref.startsWith("HEAD -> ") ? ref.slice(8) : ref;
}

export function breakHashLines(hash: string, maxLineLength = 20): string {
  if (hash.length <= maxLineLength) return hash;
  const lineCount = Math.ceil(hash.length / maxLineLength);
  const lineLength = Math.ceil(hash.length / lineCount);
  const lines: string[] = [];
  for (let index = 0; index < hash.length; index += lineLength) {
    lines.push(hash.slice(index, index + lineLength));
  }
  return lines.join("\n");
}

export function colorForSlot(palette: string[], theme: Theme, slot: number): string {
  return palette[((slot % palette.length) + palette.length) % palette.length] ?? theme.colors.accent;
}
