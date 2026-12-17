import type { GitCommit } from "../shared/git-tree";

export type GraphPoint = {
  /** Lane index (0-based). */
  lane: number;
  /** Fraction of the row height: 0 top, 0.5 center, 1 bottom. */
  y: number;
};

export type GraphSegment = {
  from: GraphPoint;
  to: GraphPoint;
  color: number;
};

export type GraphRow = {
  commit: GitCommit;
  lane: number;
  segments: GraphSegment[];
};

export type GraphLayout = {
  rows: GraphRow[];
  laneCount: number;
};

export type GraphLayoutState = {
  active: (string | null)[];
  rows: GraphRow[];
  laneCount: number;
};

const TOP_CENTER = 0.5;
const BOTTOM = 1;

export function createGraphLayoutState(): GraphLayoutState {
  return {
    active: [],
    rows: [],
    laneCount: 1,
  };
}

export function extendGraphLayout(
  state: GraphLayoutState,
  commits: GitCommit[],
): GraphLayoutState {
  const active = state.active.slice();
  const rows = state.rows.slice();
  let laneCount = state.laneCount;

  for (const commit of commits) {
    const before = active.slice();
    const matching: number[] = [];
    for (let i = 0; i < active.length; i += 1) {
      if (active[i] === commit.fullHash) matching.push(i);
    }

    let lane = matching.length > 0 ? matching[0] : -1;
    if (lane === -1) {
      const free = active.findIndex((entry) => entry === null);
      if (free >= 0) {
        lane = free;
      } else {
        lane = active.length;
        active.push(null);
      }
    }

    for (const match of matching) {
      if (match !== lane) active[match] = null;
    }
    active[lane] = null;

    const parents = commit.parents;
    if (parents.length > 0) {
      active[lane] = parents[0];
      for (let p = 1; p < parents.length; p += 1) {
        let free = active.findIndex((entry) => entry === null);
        if (free === -1) {
          free = active.length;
          active.push(null);
        }
        active[free] = parents[p];
      }
    }

    const after = active.slice();
    const segments: GraphSegment[] = [];
    const maxLane = Math.max(before.length, after.length);

    for (let i = 0; i < maxLane; i += 1) {
      if (i === lane) continue;
      const b = before[i] ?? null;
      const a = after[i] ?? null;

      if (matching.includes(i)) {
        segments.push({
          from: { lane: i, y: 0 },
          to: { lane, y: TOP_CENTER },
          color: i,
        });
        if (a !== null) {
          segments.push({
            from: { lane, y: TOP_CENTER },
            to: { lane: i, y: BOTTOM },
            color: i,
          });
        }
        continue;
      }

      if (b !== null && a !== null) {
        segments.push({
          from: { lane: i, y: 0 },
          to: { lane: i, y: BOTTOM },
          color: i,
        });
      } else if (b !== null && a === null) {
        segments.push({
          from: { lane: i, y: 0 },
          to: { lane: i, y: BOTTOM },
          color: i,
        });
      } else if (b === null && a !== null) {
        segments.push({
          from: { lane, y: TOP_CENTER },
          to: { lane: i, y: BOTTOM },
          color: i,
        });
      }
    }

    const hadIncoming = matching.length > 0;
    if (hadIncoming) {
      segments.push({
        from: { lane, y: 0 },
        to: { lane, y: TOP_CENTER },
        color: lane,
      });
    }
    if (parents.length > 0 && after[lane] !== null) {
      segments.push({
        from: { lane, y: TOP_CENTER },
        to: { lane, y: BOTTOM },
        color: lane,
      });
    }

    rows.push({ commit, lane, segments });
    laneCount = Math.max(laneCount, before.length, after.length);

    while (active.length > 0 && active[active.length - 1] === null) {
      active.pop();
    }
  }

  return { active, rows, laneCount };
}

export function layoutGraph(commits: GitCommit[]): GraphLayout {
  const state = extendGraphLayout(createGraphLayoutState(), commits);
  return { rows: state.rows, laneCount: Math.max(1, state.laneCount) };
}

export function mergeBranchColorSlot(row: GraphRow): number | null {
  if (row.commit.parents.length <= 1) return null;
  const branchEdge = row.segments.find(
    (segment) =>
      segment.from.lane === row.lane &&
      segment.from.y === 0.5 &&
      segment.to.lane !== row.lane,
  );
  return branchEdge ? branchEdge.color : null;
}
