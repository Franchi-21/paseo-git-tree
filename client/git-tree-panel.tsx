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
import {
  COMMITS_PAGE_SIZE,
  JUMP_HIGHLIGHT_MS,
  ORDER_LABEL_KEYS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_RESULT_LIMIT,
  colorForSlot,
  localizeError,
  refBranchName,
} from "./git-tree-helpers";
import {
  buildCommitSearchIndex,
  commitSearchTokens,
  filterBranches,
  limitSearchResults,
  matchCommitHashes,
} from "./git-tree-filters";
import { GitTreeHistoryHeader } from "./git-tree-history-header";
import { createGitTreeStyles } from "./git-tree-styles";
import { useGitTreeI18n, type LanguagePreference } from "./i18n";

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
  const [orderMenuOpen, setOrderMenuOpen] = useState(false);
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [commitSearch, setCommitSearch] = useState("");
  const [debouncedCommitSearch, setDebouncedCommitSearch] = useState("");
  const [pendingJump, setPendingJump] = useState<{ fullHash: string; nonce: number } | null>(
    null,
  );
  const [jumpHighlight, setJumpHighlight] = useState<{
    fullHash: string;
    nonce: number;
  } | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [compactHeaderBottom, setCompactHeaderBottom] = useState(0);
  const listRef = useRef<FlatList<GraphRow>>(null);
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
  }, [directory, branchFilter, historyOrder]);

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
    queryKey: ["git-tree-commits", directory, branchFilter ?? "all", historyOrder],
    queryFn: ({ pageParam }) =>
      loadGitCommits({
        directory,
        ...(branchFilter ? { branch: branchFilter } : {}),
        order: historyOrder,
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
    if (historyOrder === "author") {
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

    const scope = `${directory}|${branchFilter ?? "all"}|${historyOrder}`;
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
  }, [allCommits, branchFilter, directory, historyOrder]);

  const rowHeightFor = useCallback(
    (row: GraphRow) => {
      const hasBody = row.commit.body.length > 0;
      return layout.compact ? (hasBody ? 48 : 36) : hasBody ? 54 : 40;
    },
    [layout.compact],
  );
  const rowOffsets = useMemo(() => {
    const offsets: number[] = [];
    let offset = layout.compact ? compactHeaderBottom : 0;
    for (const row of graph.rows) {
      offsets.push(offset);
      offset += rowHeightFor(row);
    }
    return offsets;
  }, [graph.rows, rowHeightFor, layout.compact, compactHeaderBottom]);
  const getItemLayout = useCallback(
    (_data: ArrayLike<GraphRow> | null | undefined, index: number) => {
      const row = graph.rows[index];
      return {
        length: row ? rowHeightFor(row) : 0,
        offset: rowOffsets[index] ?? 0,
        index,
      };
    },
    [graph.rows, rowHeightFor, rowOffsets],
  );

  useEffect(() => {
    if (!pendingJump) return;
    const index = graph.rows.findIndex(
      (row) => row.commit.fullHash === pendingJump.fullHash,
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
  }, [graph.rows, pendingJump, reduceMotion]);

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
  const searchTokens = useMemo(
    () => commitSearchTokens(debouncedCommitSearch),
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
  const matchedHashes = useMemo(
    () => matchCommitHashes(graphCommits, commitSearchIndex, searchTokens),
    [commitSearchIndex, graphCommits, searchTokens],
  );
  const graphSearchActive = searchTokens.length > 0;

  const searchQuery = useQuery({
    queryKey: ["git-tree-search", directory, branchFilter ?? "all", debouncedCommitSearch],
    queryFn: () =>
      searchGitCommits({
        directory,
        ...(branchFilter ? { branch: branchFilter } : {}),
        query: debouncedCommitSearch,
        limit: SEARCH_RESULT_LIMIT,
      }),
    enabled: directory.length > 0 && data?.isGitRepo === true && debouncedCommitSearch.length > 0,
    staleTime: 30_000,
  });
  const searchPending =
    searchActive &&
    (trimmedCommitSearch !== debouncedCommitSearch ||
      searchQuery.isPending ||
      searchQuery.isFetching);
  const searchResults = useMemo(
    () => searchQuery.data?.commits ?? [],
    [searchQuery.data],
  );
  const searchHasMore = searchQuery.data?.hasMore ?? false;
  const searchError =
    localizeError(t, searchQuery.data?.error, searchQuery.data?.errorCode) ??
    (searchQuery.error instanceof Error
      ? searchQuery.error.message
      : searchQuery.error
        ? String(searchQuery.error)
        : null);
  const visibleSearchResults = useMemo(
    () => limitSearchResults(searchResults),
    [searchResults],
  );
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
  };
  const handleOpenLanguage = () => {
    setLanguageMenuOpen(true);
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
      visibleSearchResults={visibleSearchResults}
      searchHasMore={searchHasMore}
      selectedCommit={selectedCommit}
      onSelectSearchCommit={handleSelectSearchCommit}
      colorFor={colorFor}
      laneByHash={laneByHash}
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

  const showGraph = historyOrder !== "author";
  const renderGraphRow = ({ item: row }: { item: GraphRow }) => {
    const rowHeight = rowHeightFor(row);
    return (
      <View style={layout.compact ? styles.graphRowCompact : undefined}>
        <GraphRowView
          row={row}
          rowHeight={rowHeight}
          laneWidth={laneWidth}
          graphWidth={showGraph ? graphWidth : 0}
          showGraph={showGraph}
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
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {layout.compact ? (
        <FlatList
          ref={listRef}
          data={graph.rows}
          extraData={listExtraData}
          keyExtractor={(item) => item.commit.fullHash}
          renderItem={renderGraphRow}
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
              <Text style={styles.mutedText}>{t("noCommitsYet")}</Text>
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
                  data={graph.rows}
                  extraData={listExtraData}
                  keyExtractor={(item) => item.commit.fullHash}
                  renderItem={renderGraphRow}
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
                      {t("noCommitsYet")}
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
    </View>
  );
}
