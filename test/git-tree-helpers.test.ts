import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  breakHashLines,
  colorForSlot,
  localizeError,
  refBranchName,
  statusColor,
  type Theme,
  type Translate,
} from "../client/git-tree-helpers";

const theme = {
  colors: {
    accent: "#accent",
    foregroundMuted: "#muted",
    statusSuccess: "#success",
    statusWarning: "#warning",
    statusDanger: "#danger",
  },
} as unknown as Theme;

const translate = ((key: string) => `translated:${key}`) as Translate;

describe("localizeError", () => {
  test("localizes known error codes and ignores raw message", () => {
    assert.equal(
      localizeError(translate, "raw git failure", "historySortTimeout"),
      "translated:historySortTimeout",
    );
    assert.equal(
      localizeError(translate, "raw git failure", "searchTimeout"),
      "translated:searchTimeout",
    );
    assert.equal(
      localizeError(translate, "raw git failure", "rescueScanTimeout"),
      "translated:danglingTimeout",
    );
  });

  test("passes through raw errors and handles missing values", () => {
    assert.equal(localizeError(translate, "raw git failure"), "raw git failure");
    assert.equal(localizeError(translate, "raw git failure", null), "raw git failure");
    assert.equal(localizeError(translate, null), null);
    assert.equal(localizeError(translate, undefined), null);
  });
});

describe("statusColor", () => {
  test("maps deleted and unmerged codes to danger", () => {
    assert.equal(statusColor(" D", theme), "#danger");
    assert.equal(statusColor("D ", theme), "#danger");
    assert.equal(statusColor("UU", theme), "#danger");
    assert.equal(statusColor("UA", theme), "#danger");
  });

  test("maps untracked, added, and modified codes", () => {
    assert.equal(statusColor("??", theme), "#muted");
    assert.equal(statusColor("A ", theme), "#success");
    assert.equal(statusColor(" M", theme), "#warning");
    assert.equal(statusColor("R ", theme), "#warning");
  });
});

describe("refBranchName", () => {
  test("strips HEAD arrow prefix only", () => {
    assert.equal(refBranchName("HEAD -> main"), "main");
    assert.equal(refBranchName("HEAD -> feature/x"), "feature/x");
    assert.equal(refBranchName("origin/main"), "origin/main");
    assert.equal(refBranchName("tag: v1.0.0"), "tag: v1.0.0");
  });
});

describe("breakHashLines", () => {
  test("keeps short hashes untouched", () => {
    assert.equal(breakHashLines("abc123", 20), "abc123");
    assert.equal(breakHashLines("a".repeat(20)), "a".repeat(20));
  });

  test("splits long hashes into balanced lines", () => {
    const hash = "0123456789abcdef0123456789abcdef01234567";
    const broken = breakHashLines(hash);
    const lines = broken.split("\n");
    assert.equal(lines.length, 2);
    assert.equal(lines[0], "0123456789abcdef0123");
    assert.equal(lines[1], "456789abcdef01234567");
    assert.equal(lines.join(""), hash);
  });

  test("balances an uneven number of characters", () => {
    const hash = "a".repeat(41);
    const lines = breakHashLines(hash).split("\n");
    assert.deepEqual(
      lines.map((line) => line.length),
      [14, 14, 13],
    );
    assert.equal(lines.join(""), hash);
  });
});

describe("colorForSlot", () => {
  const palette = ["#red", "#green", "#blue"];

  test("wraps positive and negative slots", () => {
    assert.equal(colorForSlot(palette, theme, 0), "#red");
    assert.equal(colorForSlot(palette, theme, 4), "#green");
    assert.equal(colorForSlot(palette, theme, -1), "#blue");
    assert.equal(colorForSlot(palette, theme, -4), "#blue");
  });

  test("falls back to accent when palette is empty", () => {
    assert.equal(colorForSlot([], theme, 0), "#accent");
    assert.equal(colorForSlot([], theme, 3), "#accent");
  });
});
