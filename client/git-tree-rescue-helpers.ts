import type { GitReflogKind } from "../shared/git-tree";
import type { Theme } from "./git-tree-helpers";
import type { MessageKey } from "./i18n";

export const REFLOG_PAGE_SIZE = 100;
export const RESCUE_LIMIT = 100;
export const RESCUE_SEARCH_DEBOUNCE_MS = 200;

export { REFLOG_KINDS } from "../shared/rescue-search";

export const REFLOG_KIND_LABEL_KEYS: Record<GitReflogKind, MessageKey> = {
  commit: "reflogKindCommit",
  checkout: "reflogKindCheckout",
  reset: "reflogKindReset",
  rebase: "reflogKindRebase",
  merge: "reflogKindMerge",
  pull: "reflogKindPull",
  branch: "reflogKindBranch",
  other: "reflogKindOther",
};

export function reflogKindColor(kind: GitReflogKind, theme: Theme): string {
  switch (kind) {
    case "commit":
      return theme.colors.statusSuccess;
    case "reset":
      return theme.colors.statusDanger;
    case "rebase":
      return theme.colors.statusWarning;
    case "checkout":
    case "merge":
    case "pull":
    case "branch":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}

export function rescueBranchCommand(fullHash: string, shortHash: string): string {
  return `git branch rescue-${shortHash} ${fullHash}`;
}
