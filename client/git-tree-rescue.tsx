import { useRpc } from "@getpaseo/plugin/client";
import { Icon, ScrollView, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { gitTreeReflogRpc, gitTreeRescueRpc } from "../shared/git-tree";
import {
  filterRescueCommits,
  parseRescueSearchQuery,
  setSearchKindToken,
} from "../shared/rescue-search";
import { localizeError, type Theme, type Translate } from "./git-tree-helpers";
import {
  REFLOG_KINDS,
  REFLOG_KIND_LABEL_KEYS,
  REFLOG_PAGE_SIZE,
  RESCUE_LIMIT,
  RESCUE_SEARCH_DEBOUNCE_MS,
  reflogKindColor,
  rescueBranchCommand,
} from "./git-tree-rescue-helpers";
import type { GitTreeStyles } from "./git-tree-styles";

export function GitTreeRescueOverlay({
  styles,
  theme,
  t,
  directory,
  branches,
  onClose,
}: {
  styles: GitTreeStyles;
  theme: Theme;
  t: Translate;
  directory: string;
  branches: readonly string[];
  onClose: () => void;
}) {
  const [refFilter, setRefFilter] = useState<string | null>(null);
  const [reflogSearch, setReflogSearch] = useState("");
  const [debouncedReflogSearch, setDebouncedReflogSearch] = useState("");
  const [rescueSearch, setRescueSearch] = useState("");
  const [scanRequested, setScanRequested] = useState(false);
  const [scanNonce, setScanNonce] = useState(0);
  const loadReflog = useRpc(gitTreeReflogRpc);
  const loadRescue = useRpc(gitTreeRescueRpc);
  const toast = useToast();

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedReflogSearch(reflogSearch), RESCUE_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [reflogSearch]);

  const liveReflogSearch = useMemo(() => parseRescueSearchQuery(reflogSearch), [reflogSearch]);
  const parsedReflogSearch = useMemo(
    () => parseRescueSearchQuery(debouncedReflogSearch),
    [debouncedReflogSearch],
  );
  const parsedRescueSearch = useMemo(() => parseRescueSearchQuery(rescueSearch), [rescueSearch]);

  const reflogQuery = useInfiniteQuery({
    queryKey: ["git-tree-reflog", directory, refFilter ?? "all", parsedReflogSearch.filters],
    queryFn: ({ pageParam }) =>
      loadReflog({
        directory,
        ...(refFilter ? { ref: refFilter } : {}),
        ...(parsedReflogSearch.active ? { filters: parsedReflogSearch.filters } : {}),
        offset: pageParam,
        limit: REFLOG_PAGE_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextOffset : undefined),
    enabled: directory.length > 0,
  });

  const entries = useMemo(
    () => reflogQuery.data?.pages.flatMap((page) => page.entries) ?? [],
    [reflogQuery.data],
  );
  const reflogErrorPage = reflogQuery.data?.pages.find((page) => page.error || page.errorCode);
  const reflogQueryError =
    reflogQuery.error instanceof Error
      ? reflogQuery.error.message
      : reflogQuery.error
        ? String(reflogQuery.error)
        : null;
  const reflogError =
    localizeError(t, reflogErrorPage?.error, reflogErrorPage?.errorCode) ?? reflogQueryError;
  const reflogHasMore = reflogQuery.hasNextPage ?? false;

  const rescueQuery = useQuery({
    queryKey: ["git-tree-rescue", directory, scanNonce],
    queryFn: () => loadRescue({ directory, limit: RESCUE_LIMIT }),
    enabled: scanRequested && directory.length > 0,
    staleTime: Infinity,
  });
  const rescueData = rescueQuery.data;
  const rescueQueryError =
    rescueQuery.error instanceof Error
      ? rescueQuery.error.message
      : rescueQuery.error
        ? String(rescueQuery.error)
        : null;
  const rescueError =
    localizeError(t, rescueData?.error, rescueData?.errorCode) ?? rescueQueryError;
  const rescuePending = scanRequested && (rescueQuery.isPending || rescueQuery.isFetching);
  const filteredRescueCommits = useMemo(
    () => filterRescueCommits(rescueData?.commits ?? [], parsedRescueSearch.filters),
    [rescueData?.commits, parsedRescueSearch],
  );

  const refOptions: { value: string | null; label: string }[] = [
    { value: null, label: t("rescueAllRefs") },
    { value: "HEAD", label: "HEAD" },
    ...branches.map((name) => ({ value: name, label: name })),
  ];

  const handleCopy = async (text: string, successMessage: string) => {
    try {
      await copyText(text);
      toast.show(successMessage);
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  const handleScan = () => {
    setScanRequested(true);
    setScanNonce((nonce) => nonce + 1);
  };

  return (
    <View style={[styles.languageOverlay, styles.rescueOverlay]}>
      <Pressable accessible={false} style={styles.languageBackdrop} onPress={onClose} />
      <View style={[styles.languageDialog, styles.rescueDialog]}>
        <View style={styles.languageDialogHeader}>
          <Icon name="History" size={18} color={theme.colors.foreground} />
          <Text style={styles.languageDialogTitle} numberOfLines={1}>
            {t("rescueTitle")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("closeLabel")}
            style={styles.languageCloseButton}
            onPress={onClose}
          >
            <Icon name="X" size={16} color={theme.colors.foreground} />
          </Pressable>
        </View>
        <ScrollView
          style={[styles.languageOptionsScroll, styles.rescueBodyScroll]}
          contentContainerStyle={styles.rescueContent}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.rescueIntro}>{t("rescueIntro")}</Text>

          <View style={styles.rescueSection}>
            <View style={styles.rescueSectionHeader}>
              <Text style={styles.sectionTitle}>{t("reflogTitle")}</Text>
              <View style={styles.sectionCount}>
                <Text style={styles.sectionCountText}>
                  {entries.length}
                  {reflogHasMore ? "+" : ""}
                </Text>
              </View>
            </View>
            <View style={styles.rescueSearchWrap}>
              <View style={styles.searchRow}>
                <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
                <TextInput
                  value={reflogSearch}
                  onChangeText={setReflogSearch}
                  placeholder={t("reflogSearchPlaceholder")}
                  placeholderTextColor={theme.colors.foregroundMuted}
                  selectionColor={theme.colors.accent}
                  style={styles.searchInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel={t("reflogSearchLabel")}
                />
                {reflogSearch.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("clearRescueSearchLabel")}
                    onPress={() => setReflogSearch("")}
                  >
                    <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.rescueSearchHint}>{t("reflogSearchHint")}</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rescueChipsRow}
              accessibilityLabel={t("reflogRefFilterLabel")}
            >
              {refOptions.map((option) => {
                const active = refFilter === option.value;
                return (
                  <Pressable
                    key={option.value ?? "all"}
                    accessibilityRole="button"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                    style={[styles.rescueChip, active ? styles.rescueChipActive : null]}
                    onPress={() => setRefFilter(option.value)}
                  >
                    <Text
                      style={[
                        styles.rescueChipText,
                        active ? styles.rescueChipTextActive : null,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.rescueChipsRow}
              accessibilityLabel={t("reflogKindFilterLabel")}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("reflogAllKinds")}
                accessibilityState={{ selected: liveReflogSearch.filters.kinds.length === 0 }}
                style={[
                  styles.rescueChip,
                  liveReflogSearch.filters.kinds.length === 0 ? styles.rescueChipActive : null,
                ]}
                onPress={() => setReflogSearch(setSearchKindToken(reflogSearch, null))}
              >
                <Text
                  style={[
                    styles.rescueChipText,
                    liveReflogSearch.filters.kinds.length === 0
                      ? styles.rescueChipTextActive
                      : null,
                  ]}
                >
                  {t("reflogAllKinds")}
                </Text>
              </Pressable>
              {REFLOG_KINDS.map((kind) => {
                const active = liveReflogSearch.filters.kinds.includes(kind);
                return (
                  <Pressable
                    key={kind}
                    accessibilityRole="button"
                    accessibilityLabel={t(REFLOG_KIND_LABEL_KEYS[kind])}
                    accessibilityState={{ selected: active }}
                    style={[styles.rescueChip, active ? styles.rescueChipActive : null]}
                    onPress={() => setReflogSearch(setSearchKindToken(reflogSearch, kind))}
                  >
                    <Text
                      style={[
                        styles.rescueChipText,
                        active ? styles.rescueChipTextActive : null,
                      ]}
                    >
                      {t(REFLOG_KIND_LABEL_KEYS[kind])}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {reflogError ? (
              <>
                <Text style={styles.rescueStateText}>{t("reflogLoadFailed")}</Text>
                <Text style={styles.errorText}>{reflogError}</Text>
              </>
            ) : reflogQuery.isPending ? (
              <Text style={styles.rescueStateText}>{t("reflogLoading")}</Text>
            ) : entries.length === 0 ? (
              <Text style={styles.rescueStateText}>
                {parsedReflogSearch.active ? t("reflogNoMatches") : t("reflogEmpty")}
              </Text>
            ) : (
              <>
                {entries.map((entry, index) => {
                  const kindColor = reflogKindColor(entry.kind, theme);
                  return (
                    <View
                      key={`${entry.fullRef}:${entry.fullHash}:${entry.timestamp}:${index}`}
                      style={styles.rescueRow}
                    >
                      <View style={styles.rescueRowHeader}>
                        <View style={[styles.rescueKindBadge, { borderColor: kindColor }]}>
                          <Text style={[styles.rescueKindText, { color: kindColor }]}>
                            {t(REFLOG_KIND_LABEL_KEYS[entry.kind])}
                          </Text>
                        </View>
                        <View style={styles.rescueRefBadge}>
                          <Text style={styles.rescueRefText}>{entry.ref}</Text>
                        </View>
                        <Text selectable style={styles.rescueHash}>
                          {entry.hash}
                        </Text>
                        <Text style={styles.rescueDate}>
                          {new Date(entry.timestamp * 1000).toLocaleString()}
                        </Text>
                      </View>
                      <Text style={styles.rescueAction}>{entry.action}</Text>
                      {entry.subject ? (
                        <Text numberOfLines={2} style={styles.rescueSubject}>
                          {entry.subject}
                        </Text>
                      ) : null}
                      <View style={styles.rescueRowFooter}>
                        <Text style={styles.rescueMeta}>{entry.actor}</Text>
                      </View>
                      <View style={styles.rescueRowActions}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${t("copyHash")} ${entry.hash}`}
                          style={styles.rescueCopyButton}
                          onPress={() => void handleCopy(entry.fullHash, t("copiedHash"))}
                        >
                          <Text style={styles.rescueCopyText}>{t("copyHash")}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${t("copyCommand")} ${entry.hash}`}
                          style={styles.rescueCopyButton}
                          onPress={() =>
                            void handleCopy(
                              rescueBranchCommand(entry.fullHash, entry.hash),
                              t("copiedCommand"),
                            )
                          }
                        >
                          <Text style={styles.rescueCopyText}>{t("copyCommand")}</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
                {reflogHasMore ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("reflogLoadMore")}
                    style={styles.loadMoreButton}
                    disabled={reflogQuery.isFetchingNextPage}
                    onPress={() => void reflogQuery.fetchNextPage()}
                  >
                    <Text style={styles.loadMoreText}>
                      {reflogQuery.isFetchingNextPage ? t("reflogLoadingMore") : t("reflogLoadMore")}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>

          <View style={styles.rescueSection}>
            <View style={styles.rescueSectionHeader}>
              <Text style={styles.sectionTitle}>{t("danglingTitle")}</Text>
            </View>
            <Text style={styles.rescueStateText}>{t("danglingDescription")}</Text>
            <View style={styles.rescueRowActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={rescueData ? t("danglingRescan") : t("danglingScan")}
                style={[styles.refreshButton, rescuePending ? styles.rescueScanButtonDisabled : null]}
                disabled={rescuePending}
                onPress={handleScan}
              >
                <Text style={styles.refreshText}>
                  {rescuePending
                    ? t("danglingScanning")
                    : rescueData
                      ? t("danglingRescan")
                      : t("danglingScan")}
                </Text>
              </Pressable>
            </View>
            {rescueError ? (
              <>
                <Text style={styles.rescueStateText}>{t("danglingScanFailed")}</Text>
                <Text style={styles.errorText}>{rescueError}</Text>
              </>
            ) : rescueData ? (
              <>
                {rescueData.commits.length === 0 ? (
                  <Text style={styles.rescueStateText}>{t("danglingEmpty")}</Text>
                ) : (
                  <>
                    <View style={styles.rescueSearchWrap}>
                      <View style={styles.searchRow}>
                        <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
                        <TextInput
                          value={rescueSearch}
                          onChangeText={setRescueSearch}
                          placeholder={t("danglingSearchPlaceholder")}
                          placeholderTextColor={theme.colors.foregroundMuted}
                          selectionColor={theme.colors.accent}
                          style={styles.searchInput}
                          autoCapitalize="none"
                          autoCorrect={false}
                          accessibilityLabel={t("danglingSearchLabel")}
                        />
                        {rescueSearch.length > 0 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t("clearRescueSearchLabel")}
                            onPress={() => setRescueSearch("")}
                          >
                            <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.rescueSearchHint}>{t("danglingSearchHint")}</Text>
                    </View>
                    <View style={styles.rescueRowHeader}>
                      <Text style={styles.rescueMeta}>
                        {parsedRescueSearch.active
                          ? t("danglingShown", {
                              shown: filteredRescueCommits.length,
                              total: rescueData.commits.length,
                            })
                          : t("danglingFound", { count: rescueData.commits.length })}
                      </Text>
                    </View>
                    {rescueData.truncated ? (
                      <Text style={styles.rescueStateText}>
                        {t("danglingTruncated", { count: rescueData.commits.length })}
                      </Text>
                    ) : null}
                    {filteredRescueCommits.length === 0 ? (
                      <Text style={styles.rescueStateText}>{t("danglingNoMatches")}</Text>
                    ) : null}
                    {filteredRescueCommits.map((commit, index) => (
                      <View
                        key={`${commit.fullHash}:${index}`}
                        style={styles.rescueRow}
                      >
                        <View style={styles.rescueRowHeader}>
                          <Text selectable style={styles.rescueHash}>
                            {commit.hash}
                          </Text>
                          <Text style={styles.rescueDate}>{commit.date}</Text>
                        </View>
                        <Text style={styles.rescueSubject}>{commit.subject}</Text>
                        <Text selectable style={styles.rescueHashFull}>
                          {commit.fullHash}
                        </Text>
                        <View style={styles.rescueRowFooter}>
                          <Text style={styles.rescueMeta}>{commit.author}</Text>
                        </View>
                        <View style={styles.rescueRowActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${t("copyHash")} ${commit.hash}`}
                            style={styles.rescueCopyButton}
                            onPress={() => void handleCopy(commit.fullHash, t("copiedHash"))}
                          >
                            <Text style={styles.rescueCopyText}>{t("copyHash")}</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${t("copyCommand")} ${commit.hash}`}
                            style={styles.rescueCopyButton}
                            onPress={() =>
                              void handleCopy(
                                rescueBranchCommand(commit.fullHash, commit.hash),
                                t("copiedCommand"),
                              )
                            }
                          >
                            <Text style={styles.rescueCopyText}>{t("copyCommand")}</Text>
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </>
                )}
              </>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
