import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { GitCommit } from "../shared/git-tree";
import {
  createGraphLayoutState,
  extendGraphLayout,
  layoutGraph,
  mergeBranchColorSlot,
  type GraphLayout,
  type GraphSegment,
} from "../client/graph-layout";

function commit(id: string, parents: string[] = []): GitCommit {
  return {
    hash: id,
    fullHash: id,
    parents,
    author: "Test Author",
    date: "now",
    timestamp: 0,
    refs: [],
    subject: id,
    body: "",
  };
}

function assertLayoutInvariants(layout: GraphLayout, commits: GitCommit[]): void {
  assert.equal(layout.rows.length, commits.length);
  assert.ok(layout.laneCount >= 1);

  const lanes = new Set<number>();
  const yValues = new Set([0, 0.5, 1]);

  layout.rows.forEach((row, index) => {
    assert.equal(row.commit, commits[index]);
    assert.ok(Number.isInteger(row.lane));
    assert.ok(row.lane >= 0 && row.lane < layout.laneCount);
    lanes.add(row.lane);

    for (const segment of row.segments) {
      assertSegmentInvariants(segment, layout.laneCount, lanes, yValues);
    }
  });
}

function assertSegmentInvariants(
  segment: GraphSegment,
  laneCount: number,
  lanes: Set<number>,
  yValues: Set<number>,
): void {
  assert.ok(segment.from.lane >= 0 && segment.from.lane < laneCount);
  assert.ok(segment.to.lane >= 0 && segment.to.lane < laneCount);
  assert.ok(yValues.has(segment.from.y));
  assert.ok(yValues.has(segment.to.y));
  assert.ok(segment.from.y <= segment.to.y);
  assert.ok(Number.isInteger(segment.color));
  assert.ok(segment.color >= 0 && segment.color < laneCount);
  lanes.add(segment.from.lane);
  lanes.add(segment.to.lane);
}

describe("layoutGraph", () => {
  test("returns an empty single-lane layout for no commits", () => {
    assert.deepEqual(layoutGraph([]), { rows: [], laneCount: 1 });
  });

  test("lays out linear history on a single lane", () => {
    const commits = [commit("c3", ["c2"]), commit("c2", ["c1"]), commit("c1")];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.equal(layout.laneCount, 1);
    assert.deepEqual(
      layout.rows.map((row) => row.lane),
      [0, 0, 0],
    );
    assert.deepEqual(layout.rows[0]?.segments, [
      { from: { lane: 0, y: 0.5 }, to: { lane: 0, y: 1 }, color: 0 },
    ]);
    assert.equal(layout.rows[1]?.segments.length, 2);
    assert.equal(layout.rows[2]?.segments.length, 1);
    assert.deepEqual(layout.rows[2]?.segments[0], {
      from: { lane: 0, y: 0 },
      to: { lane: 0, y: 0.5 },
      color: 0,
    });
  });

  test("draws branches, merges, and a shared ancestor across two lanes", () => {
    const commits = [
      commit("m", ["c3", "f2"]),
      commit("c3", ["c2"]),
      commit("f2", ["c1"]),
      commit("c2", ["c1"]),
      commit("c1"),
    ];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.equal(layout.laneCount, 2);
    assert.deepEqual(
      layout.rows.map((row) => row.lane),
      [0, 0, 1, 0, 0],
    );

    const mergeRow = layout.rows[0];
    assert.ok(
      mergeRow?.segments.some(
        (segment) =>
          segment.from.lane === 0 &&
          segment.from.y === 0.5 &&
          segment.to.lane === 1 &&
          segment.to.y === 1 &&
          segment.color === 1,
      ),
    );

    const ancestorRow = layout.rows[4];
    assert.ok(
      ancestorRow?.segments.some(
        (segment) =>
          segment.from.lane === 1 &&
          segment.from.y === 0 &&
          segment.to.lane === 0 &&
          segment.to.y === 0.5 &&
          segment.color === 1,
      ),
    );
  });

  test("handles octopus merges with three parents", () => {
    const commits = [commit("o", ["a", "b", "c"]), commit("a"), commit("b"), commit("c")];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.equal(layout.laneCount, 3);
    assert.deepEqual(
      layout.rows.map((row) => row.lane),
      [0, 0, 1, 2],
    );

    assert.deepEqual(layout.rows[0]?.segments, [
      { from: { lane: 0, y: 0.5 }, to: { lane: 1, y: 1 }, color: 1 },
      { from: { lane: 0, y: 0.5 }, to: { lane: 2, y: 1 }, color: 2 },
      { from: { lane: 0, y: 0.5 }, to: { lane: 0, y: 1 }, color: 0 },
    ]);
    assert.deepEqual(layout.rows[1]?.segments, [
      { from: { lane: 1, y: 0 }, to: { lane: 1, y: 1 }, color: 1 },
      { from: { lane: 2, y: 0 }, to: { lane: 2, y: 1 }, color: 2 },
      { from: { lane: 0, y: 0 }, to: { lane: 0, y: 0.5 }, color: 0 },
    ]);
    assert.deepEqual(layout.rows[2]?.segments, [
      { from: { lane: 2, y: 0 }, to: { lane: 2, y: 1 }, color: 2 },
      { from: { lane: 1, y: 0 }, to: { lane: 1, y: 0.5 }, color: 1 },
    ]);
    assert.deepEqual(layout.rows[3]?.segments, [
      { from: { lane: 2, y: 0 }, to: { lane: 2, y: 0.5 }, color: 2 },
    ]);
  });

  test("draws both branch closure and parent edge when a merge reuses a matching lane", () => {
    const commits = [
      commit("a", ["m"]),
      commit("b", ["m"]),
      commit("m", ["p", "q"]),
      commit("q", ["p"]),
      commit("p"),
    ];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.equal(layout.laneCount, 2);
    assert.deepEqual(
      layout.rows.map((row) => row.lane),
      [0, 1, 0, 1, 0],
    );
    assert.deepEqual(layout.rows[2]?.segments, [
      { from: { lane: 1, y: 0 }, to: { lane: 0, y: 0.5 }, color: 1 },
      { from: { lane: 0, y: 0.5 }, to: { lane: 1, y: 1 }, color: 1 },
      { from: { lane: 0, y: 0 }, to: { lane: 0, y: 0.5 }, color: 0 },
      { from: { lane: 0, y: 0.5 }, to: { lane: 0, y: 1 }, color: 0 },
    ]);
    assert.deepEqual(layout.rows[3]?.segments, [
      { from: { lane: 0, y: 0 }, to: { lane: 0, y: 1 }, color: 0 },
      { from: { lane: 1, y: 0 }, to: { lane: 1, y: 0.5 }, color: 1 },
      { from: { lane: 1, y: 0.5 }, to: { lane: 1, y: 1 }, color: 1 },
    ]);
  });

  test("reuses a free lane for an extra parent of a merge", () => {
    const commits = [
      commit("m", ["a", "b"]),
      commit("a"),
      commit("b", ["c", "d"]),
      commit("c"),
      commit("d"),
    ];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.equal(layout.laneCount, 2);
    assert.deepEqual(
      layout.rows.map((row) => row.lane),
      [0, 0, 1, 1, 0],
    );
    assert.deepEqual(layout.rows[2]?.segments, [
      { from: { lane: 1, y: 0.5 }, to: { lane: 0, y: 1 }, color: 0 },
      { from: { lane: 1, y: 0 }, to: { lane: 1, y: 0.5 }, color: 1 },
      { from: { lane: 1, y: 0.5 }, to: { lane: 1, y: 1 }, color: 1 },
    ]);
  });

  test("reuses freed lanes after a branch ends", () => {
    const commits = [commit("a", ["p"]), commit("p"), commit("b")];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.equal(layout.laneCount, 1);
    assert.deepEqual(
      layout.rows.map((row) => row.lane),
      [0, 0, 0],
    );
  });

  test("handles multiple roots and interleaved branches", () => {
    const commits = [
      commit("a", ["p1"]),
      commit("b", ["p2"]),
      commit("p1"),
      commit("p2"),
    ];
    const layout = layoutGraph(commits);

    assertLayoutInvariants(layout, commits);
    assert.ok(layout.rows.some((row) => row.lane > 0));
  });
});

describe("extendGraphLayout", () => {
  test("matches full layout when commits are added in pages", () => {
    const commits = [
      commit("m", ["c3", "f2"]),
      commit("c3", ["c2"]),
      commit("f2", ["c1"]),
      commit("c2", ["c1"]),
      commit("c1"),
    ];

    const pageOne = extendGraphLayout(createGraphLayoutState(), commits.slice(0, 3));
    const pageTwo = extendGraphLayout(pageOne, commits.slice(3));
    const full = layoutGraph(commits);

    assert.equal(pageOne.rows.length, 3);
    assert.equal(pageOne.laneCount, 2);
    assert.deepEqual(pageTwo.rows, full.rows);
    assert.equal(pageTwo.laneCount, full.laneCount);
  });

  test("does not mutate the previous state", () => {
    const state = createGraphLayoutState();
    const commits = [commit("a", ["b"]), commit("b")];

    const next = extendGraphLayout(state, commits.slice(0, 1));

    assert.deepEqual(state, { active: [], rows: [], laneCount: 1 });
    assert.notEqual(next, state);
    assert.notEqual(next.rows, state.rows);
    assert.notEqual(next.active, state.active);
    assert.equal(next.rows.length, 1);
  });
});

describe("mergeBranchColorSlot", () => {
  test("returns the merged branch lane for a merge commit", () => {
    const commits = [
      commit("m", ["c3", "f2"]),
      commit("c3", ["c2"]),
      commit("f2", ["c1"]),
      commit("c2", ["c1"]),
      commit("c1"),
    ];
    const layout = layoutGraph(commits);

    assert.equal(mergeBranchColorSlot(layout.rows[0]!), 1);
  });

  test("returns the merged branch lane when a matching lane is reused", () => {
    const commits = [
      commit("a", ["m"]),
      commit("b", ["m"]),
      commit("m", ["p", "q"]),
      commit("q", ["p"]),
      commit("p"),
    ];
    const layout = layoutGraph(commits);

    assert.equal(mergeBranchColorSlot(layout.rows[2]!), 1);
  });

  test("works with flipped segments in oldest-first order", () => {
    const commits = [commit("m", ["p", "q"]), commit("q", ["p"]), commit("p")];
    const layout = layoutGraph(commits);
    const row = layout.rows[0]!;
    const flippedRow = {
      ...row,
      segments: row.segments.map((segment) => ({
        ...segment,
        from: { ...segment.from, y: 1 - segment.from.y },
        to: { ...segment.to, y: 1 - segment.to.y },
      })),
    };

    assert.equal(mergeBranchColorSlot(flippedRow), 1);
  });

  test("returns null for non-merge commits", () => {
    const layout = layoutGraph([commit("c2", ["c1"]), commit("c1")]);

    assert.equal(mergeBranchColorSlot(layout.rows[0]!), null);
    assert.equal(mergeBranchColorSlot(layout.rows[1]!), null);
  });
});
