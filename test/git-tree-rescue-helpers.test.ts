import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { GitReflogKind } from "../shared/git-tree";
import type { Theme } from "../client/git-tree-helpers";
import {
  REFLOG_KIND_LABEL_KEYS,
  REFLOG_PAGE_SIZE,
  RESCUE_LIMIT,
  reflogKindColor,
  rescueBranchCommand,
} from "../client/git-tree-rescue-helpers";

const theme = {
  colors: {
    accent: "#accent",
    foregroundMuted: "#muted",
    statusSuccess: "#success",
    statusWarning: "#warning",
    statusDanger: "#danger",
  },
} as unknown as Theme;

describe("reflog helpers", () => {
  test("exposes sane pagination sizes", () => {
    assert.equal(REFLOG_PAGE_SIZE, 100);
    assert.equal(RESCUE_LIMIT, 100);
  });

  test("maps every reflog kind to a label key", () => {
    const expected: Record<GitReflogKind, string> = {
      commit: "reflogKindCommit",
      checkout: "reflogKindCheckout",
      reset: "reflogKindReset",
      rebase: "reflogKindRebase",
      merge: "reflogKindMerge",
      pull: "reflogKindPull",
      branch: "reflogKindBranch",
      other: "reflogKindOther",
    };
    assert.deepEqual(REFLOG_KIND_LABEL_KEYS, expected);
  });

  test("colors each reflog kind from theme tokens", () => {
    assert.equal(reflogKindColor("commit", theme), "#success");
    assert.equal(reflogKindColor("reset", theme), "#danger");
    assert.equal(reflogKindColor("rebase", theme), "#warning");
    assert.equal(reflogKindColor("checkout", theme), "#accent");
    assert.equal(reflogKindColor("merge", theme), "#accent");
    assert.equal(reflogKindColor("pull", theme), "#accent");
    assert.equal(reflogKindColor("branch", theme), "#accent");
    assert.equal(reflogKindColor("other", theme), "#muted");
  });

  test("builds a read-only-friendly rescue branch command", () => {
    assert.equal(
      rescueBranchCommand("0123456789abcdef0123456789abcdef01234567", "0123456"),
      "git branch rescue-0123456 0123456789abcdef0123456789abcdef01234567",
    );
  });
});
