import {
  type PluginWorkspacePanelProps,
  useRpc,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, FlatList, Pressable, Text, View } from "react-native";
import {
  gitTreeCommitsRpc,
  gitTreeRpc,
  gitTreeSearchRpc,
  type GitCommit,
  type GitHistoryOrder,
} from "../shared/git-tree";
import {
  createGraphLayoutState,
  extendGraphLayout,
  mergeBranchColorSlot,
  type GraphLayoutState,
  type GraphRow,
} from "./graph-layout";
import {
  GitTreeChangesCard,
  GitTreeDetailsCard,
  GitTreeHeaderCard,
  GitTreeLanguageOverlay,
} from "./git-tree-cards";
import { GraphRowView } from "./git-tree-graph-row";
import { GitTreeRescueOverlay } from "./git-tree-rescue";
import {
  COMMITS_PAGE_SIZE,
  JUMP_HIGHLIGHT_MS,
  ORDER_LABEL_KEYS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_PAGE_SIZE,
  colorForSlot,
  localizeError,
  refBranchName,
} from "./git-tree-helpers";
import {
  buildCommitSearchIndex,
  buildHistoryGroups,
  dayKey,
  filterBranches,
  matchCommitFilters,
} from "./git-tree-filters";
import {
  addSearchToken,
  parseCommitSearchQuery,
  quoteSearchValue,
  removeSearchToken,
} from "./git-tree-search-query";
import { GitTreeHistoryHeader } from "./git-tree-history-header";
import { createGitTreeStyles } from "./git-tree-styles";
import { useGitTreeI18n, type LanguagePreference } from "./i18n";

type HistoryListItem =
  | {
      type: "header";
      key: string;
      groupKey: string;
      label: string;
      count: number;
      collapsed: boolean;
    }
  | { type: "commit"; row: GraphRow };

export function GitTreePanel({
  theme,
  layout,
  workspaceId,
  tab,
}: PluginWorkspacePanelProps) {
  const workspace = useWorkspace(workspaceId, (item) => ({
    directory: item.directory,
    name: item.name,
  }));
  const directory = workspace?.directory ?? "";
  const loadGitTree = useRpc(gitTreeRpc);
  const loadGitCommits = useRpc(gitTreeCommitsRpc);
  const searchGitCommits = useRpc(gitTreeSearchRpc);
  const { setTitle } = tab;
  const { language, appLanguage, effectiveLanguage, isRtl, setLanguage, t } =
    useGitTreeI18n(tab);
  const [manualSelectedCommit, setManualSelectedCommit] = useState<GitCommit | null>(null);
  const [branchFilter, setBranchFilter] = useState<string | null>(null);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branchSearch, setBranchSearch] = useState("");
  const [historyOrder, setHistoryOrder] = useState<GitHistoryOrder>("newest");
  const [noMerges, setNoMerges] = useState(false);
  const [firstParent, setFirstParent] = useState(false);
  const [orderMenuOpen, setOrderMenuOpen] = useState(false);
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [rescueOpen, setRescueOpen] = useState(false);
  const [commitSearch, setCommitSearch] = useState("");
  const [debouncedCommitSearch, setDebouncedCommitSearch] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [onlyMatches, setOnlyMatches] = useState(false);
  const [pendingJump, setPendingJump] = useState<{ fullHash: string; nonce: number } | null>(
    null,
  );
  const [jumpHighlight, setJumpHighlight] = useState<{
    fullHash: string;
    nonce: number;
  } | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [compactHeaderBottom, setCompactHeaderBottom] = useState(0);
  const listRef = useRef<FlatList<HistoryListItem>>(null);
  const jumpNonceRef = useRef(0);
  const jumpHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (enabled) => setReduceMotion(enabled),
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(
    () => () => {
      if (jumpHighlightTimerRef.current) clearTimeout(jumpHighlightTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    setPendingJump(null);
    setJumpHighlight(null);
    if (jumpHighlightTimerRef.current) {
      clearTimeout(jumpHighlightTimerRef.current);
      jumpHighlightTimerRef.current = null;
    }
  }, [directory, branchFilter, historyOrder, noMerges, firstParent]);

  useEffect(() => {
    setCollapsedGroups(new Set());
  }, [directory, branchFilter, historyOrder, noMerges, firstParent]);

  useEffect(() => {
    if (!commitSearch.trim()) setOnlyMatches(false);
  }, [commitSearch]);

  useEffect(() => {
    setTitle(
      workspace?.name ? t("tabTitleWithName", { name: workspace.name }) : t("panelTitle"),
    );
  }, [workspace?.name, setTitle, t]);

  useEffect(() => () => setTitle(null), [setTitle]);

  useEffect(() => {
    const trimmed = commitSearch.trim();
    if (!trimmed) {
      setDebouncedCommitSearch("");
      return;
    }
    const timeout = setTimeout(() => setDebouncedCommitSearch(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [commitSearch]);

  const query = useQuery({
    queryKey: ["git-tree", directory],
    queryFn: () => loadGitTree({ directory }),
    enabled: directory.length > 0,
  });

  const data = query.data;
  const commitsQuery = useInfiniteQuery({
    queryKey: [
      "git-tree-commits",
      directory,
      branchFilter ?? "all",
      historyOrder,
      noMerges,
      firstParent,
    ],
    queryFn: ({ pageParam }) =>
      loadGitCommits({
        directory,
        ...(branchFilter ? { branch: branchFilter } : {}),
        order: historyOrder,
        ...(noMerges ? { noMerges: true } : {}),
        ...(firstParent ? { firstParent: true } : {}),
        offset: pageParam,
        limit: COMMITS_PAGE_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextOffset : undefined),
    enabled: directory.length > 0 && data?.isGitRepo === true,
  });

  const allCommits = useMemo(
    () => commitsQuery.data?.pages.flatMap((page) => page.commits) ?? [],
    [commitsQuery.data],
  );
  const commitsQueryErrorMessage =
    commitsQuery.error instanceof Error
      ? commitsQuery.error.message
      : commitsQuery.error
        ? String(commitsQuery.error)
        : null;
  const firstCommitsPage = commitsQuery.data?.pages[0];
  const initialCommitsError =
    localizeError(t, firstCommitsPage?.error, firstCommitsPage?.errorCode) ??
    (allCommits.length === 0 ? commitsQueryErrorMessage : null);
  const loadMoreErrorPage = commitsQuery.data?.pages
    .slice(1)
    .find((page) => page.error || page.errorCode);
  const loadMoreError =
    localizeError(t, loadMoreErrorPage?.error, loadMoreErrorPage?.errorCode) ??
    (allCommits.length > 0 ? commitsQueryErrorMessage : null);
  const commitsHasMore = commitsQuery.hasNextPage ?? false;

  const graphCacheRef = useRef<{
    scope: string;
    processed: number;
    firstCommit: GitCommit | null;
    lastProcessedCommit: GitCommit | null;
    state: GraphLayoutState;
  } | null>(null);
  const graph = useMemo(() => {
    if (historyOrder === "author" || historyOrder === "day") {
      return {
        rows: allCommits.map((commit) => ({ commit, lane: 0, segments: [] })),
        laneCount: 1,
      };
    }
    if (historyOrder === "oldest") {
      const state = extendGraphLayout(
        createGraphLayoutState(),
        allCommits.slice().reverse(),
      );
      const rows = state.rows
        .slice()
        .reverse()
        .map((row) => ({
          ...row,
          segments: row.segments.map((segment) => ({
            ...segment,
            from: { lane: segment.from.lane, y: 1 - segment.from.y },
            to: { lane: segment.to.lane, y: 1 - segment.to.y },
          })),
        }));
      return { rows, laneCount: Math.max(1, state.laneCount) };
    }

    const scope = `${directory}|${branchFilter ?? "all"}|${historyOrder}|${noMerges ? "nm" : ""}|${firstParent ? "fp" : ""}`;
    const cached = graphCacheRef.current;
    const firstCommit = allCommits[0] ?? null;
    let state: GraphLayoutState;
    if (
      cached &&
      cached.scope === scope &&
      cached.processed <= allCommits.length &&
      cached.firstCommit === firstCommit &&
      (cached.processed === 0 ||
        allCommits[cached.processed - 1] === cached.lastProcessedCommit)
    ) {
      state =
        cached.processed === allCommits.length
          ? cached.state
          : extendGraphLayout(cached.state, allCommits.slice(cached.processed));
    } else {
      state = extendGraphLayout(createGraphLayoutState(), allCommits);
    }
    graphCacheRef.current = {
      scope,
      processed: allCommits.length,
      firstCommit,
      lastProcessedCommit:
        allCommits.length > 0 ? allCommits[allCommits.length - 1] ?? null : null,
      state,
    };
    return { rows: state.rows, laneCount: Math.max(1, state.laneCount) };
  }, [allCommits, branchFilter, directory, historyOrder, noMerges, firstParent]);

  const localBranches = useMemo(
    () => new Set((data?.branches ?? []).map((branch) => branch.name)),
    [data?.branches],
  );
  const filteredBranches = useMemo(
    () => filterBranches(data?.branches ?? [], branchSearch),
    [branchSearch, data?.branches],
  );

  const trimmedCommitSearch = commitSearch.trim();
  const searchActive = trimmedCommitSearch.length > 0;
  const parsedSearch = useMemo(
    () => parseCommitSearchQuery(debouncedCommitSearch),
    [debouncedCommitSearch],
  );
  const graphCommits = useMemo(
    () => graph.rows.map((row) => row.commit),
    [graph.rows],
  );
  const commitSearchIndex = useMemo(
    () => buildCommitSearchIndex(graphCommits),
    [graphCommits],
  );
  const matchedHashes = useMemo(() => {
    if (!parsedSearch.active || !parsedSearch.evaluableInGraph) return new Set<string>();
    return matchCommitFilters(graphCommits, commitSearchIndex, parsedSearch.filters);
  }, [commitSearchIndex, graphCommits, parsedSearch]);
  const graphSearchActive = parsedSearch.active && parsedSearch.evaluableInGraph;
  const onlyMatchesActive = onlyMatches && graphSearchActive;
  const showGraph = historyOrder === "newest" || historyOrder === "oldest";

  const searchQuery = useInfiniteQuery({
    queryKey: [
      "git-tree-search",
      directory,
      branchFilter ?? "all",
      parsedSearch.filters,
      debouncedCommitSearch,
    ],
    queryFn: ({ pageParam }) =>
      searchGitCommits({
        directory,
        ...(parsedSearch.filters.branches.length > 0
          ? { branches: parsedSearch.filters.branches }
          : branchFilter
            ? { branch: branchFilter }
            : {}),
        filters: parsedSearch.filters,
        offset: pageParam,
        limit: SEARCH_PAGE_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextOffset : undefined),
    enabled: directory.length > 0 && data?.isGitRepo === true && parsedSearch.active,
    staleTime: 30_000,
  });
  const searchPending =
    searchActive &&
    (trimmedCommitSearch !== debouncedCommitSearch ||
      searchQuery.isPending ||
      searchQuery.isFetching);
  const searchResults = useMemo(
    () => searchQuery.data?.pages.flatMap((page) => page.commits) ?? [],
    [searchQuery.data],
  );
  const searchErrorPage = searchQuery.data?.pages.find((page) => page.error || page.errorCode);
  const searchQueryError =
    searchQuery.error instanceof Error
      ? searchQuery.error.message
      : searchQuery.error
        ? String(searchQuery.error)
        : null;
  const searchError =
    localizeError(t, searchErrorPage?.error, searchErrorPage?.errorCode) ?? searchQueryError;
  const searchHasMore = searchQuery.hasNextPage ?? false;
  const searchLoadingMore = searchQuery.isFetchingNextPage;

  const displayRows = useMemo(() => {
    if (onlyMatchesActive) {
      return graph.rows
        .filter((row) => matchedHashes.has(row.commit.fullHash))
        .map((row) => ({ commit: row.commit, lane: 0, segments: [] }));
    }
    return graph.rows;
  }, [graph.rows, matchedHashes, onlyMatchesActive]);

  const groupKeyOf = useCallback(
    (commit: GitCommit) => {
      if (historyOrder === "day") return `day:${dayKey(commit.timestamp)}`;
      if (historyOrder === "author") return `author:${commit.author}`;
      return null;
    },
    [historyOrder],
  );

  const listItems = useMemo<HistoryListItem[]>(() => {
    if (historyOrder !== "day" && historyOrder !== "author") {
      return displayRows.map((row) => ({ type: "commit" as const, row }));
    }
    const rowByHash = new Map(displayRows.map((row) => [row.commit.fullHash, row]));
    const groups = buildHistoryGroups(
      displayRows.map((row) => row.commit),
      historyOrder,
    );
    const items: HistoryListItem[] = [];
    for (const group of groups) {
      const groupKey = `${historyOrder}:${group.key}`;
      const collapsed = collapsedGroups.has(groupKey);
      items.push({
        type: "header",
        key: `header:${groupKey}`,
        groupKey,
        label: group.key,
        count: group.commits.length,
        collapsed,
      });
      if (!collapsed) {
        for (const commit of group.commits) {
          const row = rowByHash.get(commit.fullHash);
          if (row) items.push({ type: "commit", row });
        }
      }
    }
    return items;
  }, [collapsedGroups, displayRows, historyOrder]);

  const rowHeightFor = useCallback(
    (row: GraphRow) => {
      const hasBody = row.commit.body.length > 0;
      return layout.compact ? (hasBody ? 48 : 36) : hasBody ? 54 : 40;
    },
    [layout.compact],
  );
  const headerHeight = layout.compact ? 32 : 36;
  const itemHeightFor = useCallback(
    (item: HistoryListItem) =>
      item.type === "header" ? headerHeight : rowHeightFor(item.row),
    [headerHeight, rowHeightFor],
  );
  const rowOffsets = useMemo(() => {
    const offsets: number[] = [];
    let offset = layout.compact ? compactHeaderBottom : 0;
    for (const item of listItems) {
      offsets.push(offset);
      offset += itemHeightFor(item);
    }
    return offsets;
  }, [compactHeaderBottom, itemHeightFor, layout.compact, listItems]);
  const getItemLayout = useCallback(
    (_data: ArrayLike<HistoryListItem> | null | undefined, index: number) => {
      const item = listItems[index];
      return {
        length: item ? itemHeightFor(item) : 0,
        offset: rowOffsets[index] ?? 0,
        index,
      };
    },
    [itemHeightFor, listItems, rowOffsets],
  );

  useEffect(() => {
    if (!pendingJump) return;
    const targetCommit = allCommits.find(
      (commit) => commit.fullHash === pendingJump.fullHash,
    );
    if (targetCommit) {
      const groupKey = groupKeyOf(targetCommit);
      if (groupKey && collapsedGroups.has(groupKey)) {
        setCollapsedGroups((prev) => {
          const next = new Set(prev);
          next.delete(groupKey);
          return next;
        });
        return;
      }
    }
    const index = listItems.findIndex(
      (item) => item.type === "commit" && item.row.commit.fullHash === pendingJump.fullHash,
    );
    if (index === -1) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({
        index,
        animated: !reduceMotion,
        viewPosition: 0.5,
      });
      if (jumpHighlightTimerRef.current) clearTimeout(jumpHighlightTimerRef.current);
      setJumpHighlight({ fullHash: pendingJump.fullHash, nonce: pendingJump.nonce });
      setPendingJump(null);
      jumpHighlightTimerRef.current = setTimeout(() => {
        setJumpHighlight(null);
        jumpHighlightTimerRef.current = null;
      }, JUMP_HIGHLIGHT_MS);
    }, 0);
    return () => clearTimeout(timer);
  }, [allCommits, collapsedGroups, groupKeyOf, listItems, pendingJump, reduceMotion]);

  const laneByHash = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of graph.rows) map.set(row.commit.fullHash, row.lane);
    return map;
  }, [graph.rows]);

  const selectedRow = useMemo(() => {
    if (!manualSelectedCommit) return graph.rows[0] ?? null;
    return (
      graph.rows.find((row) => row.commit.fullHash === manualSelectedCommit.fullHash) ?? null
    );
  }, [graph.rows, manualSelectedCommit]);
  const selectedCommit: GitCommit | null =
    selectedRow?.commit ?? manualSelectedCommit ?? graph.rows[0]?.commit ?? null;

  const matchedRows = useMemo(
    () => graph.rows.filter((row) => matchedHashes.has(row.commit.fullHash)),
    [graph.rows, matchedHashes],
  );

  const handleSelectCommit = useCallback((commit: GitCommit) => {
    setManualSelectedCommit(commit);
  }, []);
  const handleSelectSearchCommit = useCallback(
    async (commit: GitCommit) => {
      const nonce = ++jumpNonceRef.current;
      if (jumpHighlightTimerRef.current) {
        clearTimeout(jumpHighlightTimerRef.current);
        jumpHighlightTimerRef.current = null;
      }
      setJumpHighlight(null);
      setPendingJump(null);
      setCommitSearch("");
      setDebouncedCommitSearch("");
      setOnlyMatches(false);
      setManualSelectedCommit(commit);
      setOrderMenuOpen(false);
      setBranchMenuOpen(false);
      setLanguageMenuOpen(false);

      let pages = commitsQuery.data?.pages ?? [];
      const containsCommit = () =>
        pages.some((page) =>
          page.commits.some((entry) => entry.fullHash === commit.fullHash),
        );
      while (!containsCommit()) {
        const lastPage = pages[pages.length - 1];
        if (!lastPage?.hasMore) break;
        let result;
        try {
          result = await commitsQuery.fetchNextPage();
        } catch {
          break;
        }
        if (jumpNonceRef.current !== nonce) return;
        const nextPages = result.data?.pages ?? pages;
        if (nextPages.length === pages.length) break;
        pages = nextPages;
      }
      if (jumpNonceRef.current !== nonce || !containsCommit()) return;
      setPendingJump({ fullHash: commit.fullHash, nonce });
    },
    [commitsQuery],
  );
  const activeOrderLabel = t(ORDER_LABEL_KEYS[historyOrder]);
  const handleOrderSelect = (order: GitHistoryOrder) => {
    setHistoryOrder(order);
    setManualSelectedCommit(null);
    setOrderMenuOpen(false);
  };
  const handleToggleOrderMenu = () => {
    setOrderMenuOpen((open) => !open);
    setBranchMenuOpen(false);
    setLanguageMenuOpen(false);
    setBranchSearch("");
  };
  const handleToggleBranchMenu = () => {
    setBranchMenuOpen((open) => !open);
    setOrderMenuOpen(false);
    setLanguageMenuOpen(false);
    setBranchSearch("");
  };
  const handleSelectBranch = (branch: string | null) => {
    setBranchFilter(branch);
    setManualSelectedCommit(null);
    setBranchMenuOpen(false);
    setBranchSearch("");
  };
  const handleClearCommitSearch = () => {
    setCommitSearch("");
    setDebouncedCommitSearch("");
    setOnlyMatches(false);
  };
  const handleRemoveSearchToken = (rawToken: string) => {
    setCommitSearch((current) => removeSearchToken(current, rawToken));
  };
  const handleToggleMine = () => {
    const name = data?.userName;
    if (!name) return;
    const existing = parsedSearch.tokens.find(
      (token) => token.kind === "author" && token.value.toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      setCommitSearch((current) => removeSearchToken(current, existing.raw));
    } else {
      setCommitSearch((current) =>
        addSearchToken(current, `author:${quoteSearchValue(name)}`),
      );
    }
  };
  const handleToggleRecent = () => {
    const existing = parsedSearch.tokens.find(
      (token) => token.kind === "after" && token.value.toLowerCase() === "7d",
    );
    if (existing) {
      setCommitSearch((current) => removeSearchToken(current, existing.raw));
    } else {
      setCommitSearch((current) => addSearchToken(current, "after:7d"));
    }
  };
  const handleToggleCurrentBranch = () => {
    if (!data?.branch) return;
    setBranchFilter((current) => (current === data.branch ? null : data.branch));
    setManualSelectedCommit(null);
  };
  const handleToggleNoMerges = () => {
    setNoMerges((value) => !value);
    setManualSelectedCommit(null);
  };
  const handleToggleFirstParent = () => {
    setFirstParent((value) => !value);
    setManualSelectedCommit(null);
  };
  const handleToggleOnlyMatches = () => {
    setOnlyMatches((value) => !value);
  };
  const handleToggleGroup = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };
  const handleCycleMatch = useCallback(
    (direction: 1 | -1) => {
      if (matchedRows.length === 0) return;
      const currentIndex = selectedCommit
        ? matchedRows.findIndex((row) => row.commit.fullHash === selectedCommit.fullHash)
        : -1;
      const nextIndex =
        direction === 1
          ? (currentIndex + 1) % matchedRows.length
          : currentIndex <= 0
            ? matchedRows.length - 1
            : currentIndex - 1;
      const target = matchedRows[nextIndex]?.commit;
      if (!target) return;
      setManualSelectedCommit(target);
      setPendingJump({ fullHash: target.fullHash, nonce: ++jumpNonceRef.current });
      setOrderMenuOpen(false);
      setBranchMenuOpen(false);
      setLanguageMenuOpen(false);
    },
    [matchedRows, selectedCommit],
  );
  const handleLoadMoreSearch = () => {
    if (searchHasMore && !searchQuery.isFetchingNextPage) {
      void searchQuery.fetchNextPage();
    }
  };
  const handleOpenLanguage = () => {
    setLanguageMenuOpen(true);
    setRescueOpen(false);
    setOrderMenuOpen(false);
    setBranchMenuOpen(false);
    setBranchSearch("");
  };
  const handleOpenRescue = () => {
    setRescueOpen(true);
    setLanguageMenuOpen(false);
    setOrderMenuOpen(false);
    setBranchMenuOpen(false);
    setBranchSearch("");
  };
  const handleRefresh = () => {
    void query.refetch();
    void commitsQuery.refetch();
  };
  const handleSelectLanguage = (nextLanguage: LanguagePreference) => {
    setLanguage(nextLanguage);
    setLanguageMenuOpen(false);
  };

  const palette = useMemo(
    () => [
      theme.colors.accent,
      theme.colors.statusSuccess,
      theme.colors.statusWarning,
      theme.colors.statusDanger,
      theme.colors.foregroundMuted,
    ],
    [theme],
  );

  const colorFor = (slot: number) => colorForSlot(palette, theme, slot);

  const styles = useMemo(
    () => createGitTreeStyles(theme, layout.platform, layout.compact, isRtl),
    [theme, layout.platform, layout.compact, isRtl],
  );

  const monoFont = layout.platform === "ios" ? "Menlo" : "monospace";
  const laneWidth = layout.compact ? 16 : 18;
  const graphWidth = graph.laneCount * laneWidth + 6;
  const statusCount = data?.status.length ?? 0;

  if (!workspace) {
    return (
      <View style={styles.screen}>
        <View style={styles.content}>
          <Text style={styles.mutedText}>{t("workspaceUnavailable")}</Text>
        </View>
      </View>
    );
  }

  const selectedColor = selectedRow ? colorFor(selectedRow.lane) : theme.colors.accent;
  const selectedMergeColor = selectedRow
    ? colorFor(mergeBranchColorSlot(selectedRow) ?? selectedRow.lane)
    : selectedColor;
  const branchLabel = data?.detached
    ? t("detachedHead", { hash: data.head ?? "" })
    : data?.branch ?? "—";
  const selectedIsMerge = (selectedCommit?.parents.length ?? 0) > 1;
  const selectedIsBranchCommit = Boolean(
    selectedCommit?.refs.some((ref) => localBranches.has(refBranchName(ref))),
  );

  const detailsCard = selectedCommit ? (
    <GitTreeDetailsCard
      styles={styles}
      theme={theme}
      t={t}
      selectedCommit={selectedCommit}
      selectedColor={selectedColor}
      selectedMergeColor={selectedMergeColor}
      selectedIsMerge={selectedIsMerge}
      selectedIsBranchCommit={selectedIsBranchCommit}
      localBranches={localBranches}
    />
  ) : null;

  const changesCard = data ? (
    <GitTreeChangesCard styles={styles} theme={theme} t={t} status={data.status} />
  ) : null;

  const userName = data?.userName ?? null;
  const mineActive = Boolean(
    userName &&
      parsedSearch.tokens.some(
        (token) =>
          token.kind === "author" && token.value.toLowerCase() === userName.toLowerCase(),
      ),
  );
  const recentActive = parsedSearch.tokens.some(
    (token) => token.kind === "after" && token.value.toLowerCase() === "7d",
  );
  const currentBranchActive = Boolean(data?.branch && branchFilter === data.branch);

  const graphHeaderSection = data ? (
    <GitTreeHistoryHeader
      styles={styles}
      theme={theme}
      t={t}
      historyOrder={historyOrder}
      activeOrderLabel={activeOrderLabel}
      orderMenuOpen={orderMenuOpen}
      onToggleOrderMenu={handleToggleOrderMenu}
      onSelectOrder={handleOrderSelect}
      rowCount={graph.rows.length}
      commitsHasMore={commitsHasMore}
      branchFilter={branchFilter}
      branchMenuOpen={branchMenuOpen}
      onToggleBranchMenu={handleToggleBranchMenu}
      branchSearch={branchSearch}
      onChangeBranchSearch={setBranchSearch}
      filteredBranches={filteredBranches}
      onSelectBranch={handleSelectBranch}
      commitSearch={commitSearch}
      onChangeCommitSearch={setCommitSearch}
      onClearCommitSearch={handleClearCommitSearch}
      searchActive={searchActive}
      searchPending={searchPending}
      searchError={searchError}
      searchResults={searchResults}
      searchHasMore={searchHasMore}
      searchLoadingMore={searchLoadingMore}
      onLoadMoreSearch={handleLoadMoreSearch}
      searchTokens={parsedSearch.tokens}
      onRemoveSearchToken={handleRemoveSearchToken}
      selectedCommit={selectedCommit}
      onSelectSearchCommit={handleSelectSearchCommit}
      colorFor={colorFor}
      laneByHash={laneByHash}
      userName={userName}
      currentBranch={data.branch}
      mineActive={mineActive}
      recentActive={recentActive}
      currentBranchActive={currentBranchActive}
      noMerges={noMerges}
      firstParent={firstParent}
      onlyMatches={onlyMatches}
      canOnlyMatches={graphSearchActive}
      canNavigateMatches={graphSearchActive && matchedRows.length > 0}
      onToggleMine={handleToggleMine}
      onToggleRecent={handleToggleRecent}
      onSelectCurrentBranch={handleToggleCurrentBranch}
      onToggleNoMerges={handleToggleNoMerges}
      onToggleFirstParent={handleToggleFirstParent}
      onToggleOnlyMatches={handleToggleOnlyMatches}
      onNextMatch={() => handleCycleMatch(1)}
      onPreviousMatch={() => handleCycleMatch(-1)}
    />
  ) : null;

  const loadMoreFooter = (
    <View style={styles.graphFooter}>
      {commitsQuery.isFetchingNextPage ? (
        <Text style={styles.loadMoreMeta}>{t("loadingMoreCommits")}</Text>
      ) : loadMoreError ? (
        <Text style={styles.loadMoreMeta}>{t("loadMoreFailed", { error: loadMoreError })}</Text>
      ) : commitsHasMore ? (
        <>
          <Text style={styles.loadMoreMeta}>
            {t("commitsLoaded", { count: graph.rows.length })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("loadMoreLabel")}
            style={styles.loadMoreButton}
            onPress={() => void commitsQuery.fetchNextPage()}
          >
            <Text style={styles.loadMoreText}>{t("loadMore")}</Text>
          </Pressable>
        </>
      ) : graph.rows.length > 0 ? (
        <Text style={styles.loadMoreMeta}>
          {t("noMoreCommits", { count: graph.rows.length })}
        </Text>
      ) : null}
    </View>
  );

  const graphVisible = showGraph && !onlyMatchesActive;
  const renderHistoryItem = ({ item }: { item: HistoryListItem }) => {
    if (item.type === "header") {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: !item.collapsed }}
          accessibilityLabel={
            item.collapsed
              ? t("groupExpandLabel", { label: item.label })
              : t("groupCollapseLabel", { label: item.label })
          }
          style={styles.historyGroupHeader}
          onPress={() => handleToggleGroup(item.groupKey)}
        >
          <Icon
            name={item.collapsed ? "ChevronRight" : "ChevronDown"}
            size={14}
            color={theme.colors.foregroundMuted}
          />
          <Text numberOfLines={1} style={styles.historyGroupTitle}>
            {item.label}
          </Text>
          <View style={styles.sectionCount}>
            <Text style={styles.sectionCountText}>{item.count}</Text>
          </View>
        </Pressable>
      );
    }
    const row = item.row;
    const rowHeight = rowHeightFor(row);
    return (
      <View style={layout.compact ? styles.graphRowCompact : undefined}>
        <GraphRowView
          row={row}
          rowHeight={rowHeight}
          laneWidth={laneWidth}
          graphWidth={graphVisible ? graphWidth : 0}
          showGraph={graphVisible}
          theme={theme}
          palette={palette}
          localBranches={localBranches}
          selected={selectedCommit?.fullHash === row.commit.fullHash}
          highlighted={jumpHighlight?.fullHash === row.commit.fullHash}
          highlightNonce={jumpHighlight?.nonce ?? 0}
          reduceMotion={reduceMotion}
          matched={matchedHashes.has(row.commit.fullHash)}
          searchActive={graphSearchActive}
          monoFont={monoFont}
          t={t}
          rtl={isRtl}
          onSelect={handleSelectCommit}
        />
      </View>
    );
  };

  const handleEndReached = () => {
    if (commitsHasMore && !commitsQuery.isFetchingNextPage) {
      void commitsQuery.fetchNextPage();
    }
  };

  const refreshing =
    query.isFetching || (commitsQuery.isFetching && !commitsQuery.isFetchingNextPage);
  const listExtraData = [
    commitSearch,
    debouncedCommitSearch,
    searchQuery.status,
    searchQuery.dataUpdatedAt,
    searchResults.length,
    searchHasMore ? 1 : 0,
    searchError ?? "",
    selectedCommit?.fullHash ?? "",
    branchFilter ?? "",
    branchMenuOpen ? 1 : 0,
    branchSearch,
    orderMenuOpen ? 1 : 0,
    historyOrder,
    noMerges ? 1 : 0,
    firstParent ? 1 : 0,
    onlyMatches ? 1 : 0,
    Array.from(collapsedGroups).join(","),
    data?.refreshedAt ?? "",
    refreshing ? 1 : 0,
    commitsQuery.isFetchingNextPage ? 1 : 0,
    jumpHighlight ? `${jumpHighlight.fullHash}:${jumpHighlight.nonce}` : "",
    reduceMotion ? 1 : 0,
    effectiveLanguage,
  ].join("\u0000");

  const headerCard = (
    <GitTreeHeaderCard
      styles={styles}
      theme={theme}
      t={t}
      workspace={workspace}
      repoRoot={data?.repoRoot}
      isGitRepo={data?.isGitRepo}
      branchLabel={branchLabel}
      rowCount={graph.rows.length}
      commitsHasMore={commitsHasMore}
      statusCount={statusCount}
      branchCount={data?.branches.length ?? 0}
      effectiveLanguage={effectiveLanguage}
      languageMenuOpen={languageMenuOpen}
      refreshing={refreshing}
      onOpenLanguage={handleOpenLanguage}
      onOpenRescue={handleOpenRescue}
      onRefresh={handleRefresh}
    />
  );

  const languageOverlay = languageMenuOpen ? (
    <GitTreeLanguageOverlay
      styles={styles}
      theme={theme}
      t={t}
      language={language}
      appLanguage={appLanguage}
      onClose={() => setLanguageMenuOpen(false)}
      onSelectLanguage={handleSelectLanguage}
    />
  ) : null;

  const rescueOverlay =
    rescueOpen && data?.isGitRepo ? (
      <GitTreeRescueOverlay
        styles={styles}
        theme={theme}
        t={t}
        directory={directory}
        branches={data.branches.map((branch) => branch.name)}
        onClose={() => setRescueOpen(false)}
      />
    ) : null;

  const metaError = query.isError
    ? query.error instanceof Error
      ? query.error.message
      : String(query.error)
    : null;
  const loadError = data?.error ?? metaError ?? initialCommitsError;
  const initialCommitsPending =
    data?.isGitRepo === true && commitsQuery.isPending && allCommits.length === 0;

  let stateCard: ReactNode = null;
  if (query.isPending || initialCommitsPending) {
    stateCard = (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>{t("loadingGitTree")}</Text>
        {[0, 1, 2, 3, 4].map((index) => (
          <View key={index} style={styles.skeletonRow}>
            <View style={styles.skeletonDot} />
            <View style={styles.skeletonLines}>
              <View
                style={[styles.skeletonLine, { width: index % 2 === 0 ? "72%" : "55%" }]}
              />
              <View style={[styles.skeletonLine, { width: "36%" }]} />
            </View>
          </View>
        ))}
      </View>
    );
  } else if (query.isError) {
    stateCard = (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>{t("loadTreeFailed")}</Text>
        <Text style={styles.errorText}>{metaError}</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.refreshButton}
          onPress={() => {
            void query.refetch();
            void commitsQuery.refetch();
          }}
        >
          <Text style={styles.refreshText}>{t("retry")}</Text>
        </Pressable>
      </View>
    );
  } else if (!data || !data.isGitRepo) {
    stateCard = (
      <View style={styles.emptyCard}>
        <View style={styles.iconBadge}>
          <Icon name="GitBranch" size={22} color={theme.colors.foregroundMuted} />
        </View>
        <Text style={styles.emptyTitle}>{t("notGitRepo")}</Text>
        <Text style={styles.emptyText}>{workspace.directory}</Text>
      </View>
    );
  } else if (loadError) {
    stateCard = (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>{t("loadHistoryFailed")}</Text>
        <Text style={styles.errorText}>{loadError}</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.refreshButton}
          onPress={() => {
            void query.refetch();
            void commitsQuery.refetch();
          }}
        >
          <Text style={styles.refreshText}>{t("retry")}</Text>
        </Pressable>
      </View>
    );
  }

  if (stateCard !== null) {
    return (
      <View style={styles.screen}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {headerCard}
          {stateCard}
        </ScrollView>
        {languageOverlay}
        {rescueOverlay}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {layout.compact ? (
        <FlatList
          ref={listRef}
          data={listItems}
          extraData={listExtraData}
          keyExtractor={(item) =>
            item.type === "header" ? item.key : item.row.commit.fullHash
          }
          renderItem={renderHistoryItem}
          getItemLayout={getItemLayout}
          onScrollToIndexFailed={(info) => {
            const offset = rowOffsets[info.index];
            if (offset !== undefined) {
              listRef.current?.scrollToOffset({ offset, animated: true });
            }
          }}
          style={{ flex: 1 }}
          contentContainerStyle={styles.compactListContent}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View
              style={styles.compactListHeader}
              onLayout={(event) => {
                const { y, height } = event.nativeEvent.layout;
                setCompactHeaderBottom(y + height);
              }}
            >
              {headerCard}
              {detailsCard}
              <View style={styles.graphCardCompactTop}>{graphHeaderSection}</View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.compactGraphEmpty}>
              <Text style={styles.mutedText}>
                {onlyMatchesActive
                  ? t("noMatchingCommits", { query: commitSearch })
                  : t("noCommitsYet")}
              </Text>
            </View>
          }
          ListFooterComponent={
            <View style={{ gap: 12 }}>
              <View>
                <View style={styles.compactGraphFooter}>{loadMoreFooter}</View>
                <View style={styles.graphCardCompactBottom} />
              </View>
              {changesCard}
            </View>
          }
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.5}
          initialNumToRender={20}
          windowSize={7}
        />
      ) : (
        <View style={[styles.content, styles.contentDesktop]}>
          {headerCard}
          <View style={[styles.columns, styles.columnsDesktop]}>
            <View style={styles.mainColumn}>
              <View style={[styles.card, styles.graphCard, styles.graphCardFill]}>
                {graphHeaderSection}
                <FlatList
                  ref={listRef}
                  data={listItems}
                  extraData={listExtraData}
                  keyExtractor={(item) =>
                    item.type === "header" ? item.key : item.row.commit.fullHash
                  }
                  renderItem={renderHistoryItem}
                  getItemLayout={getItemLayout}
                  onScrollToIndexFailed={(info) => {
                    const offset = rowOffsets[info.index];
                    if (offset !== undefined) {
                      listRef.current?.scrollToOffset({ offset, animated: true });
                    }
                  }}
                  style={styles.graphList}
                  keyboardShouldPersistTaps="handled"
                  ListEmptyComponent={
                    <Text style={[styles.mutedText, styles.graphEmptyText]}>
                      {onlyMatchesActive
                        ? t("noMatchingCommits", { query: commitSearch })
                        : t("noCommitsYet")}
                    </Text>
                  }
                  ListFooterComponent={loadMoreFooter}
                  onEndReached={handleEndReached}
                  onEndReachedThreshold={0.5}
                  initialNumToRender={20}
                  windowSize={7}
                />
              </View>
            </View>
            <ScrollView
              style={styles.sideColumn}
              contentContainerStyle={styles.stack}
              keyboardShouldPersistTaps="handled"
            >
              {detailsCard}
              {changesCard}
            </ScrollView>
          </View>
        </View>
      )}
      {languageOverlay}
      {rescueOverlay}
    </View>
  );
}
