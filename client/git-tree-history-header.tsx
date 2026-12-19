import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { GitCommit, GitHistoryOrder } from "../shared/git-tree";
import { highlightSegments } from "./git-tree-filters";
import {
  applySearchSuggestion,
  getSearchSuggestions,
  type ParsedSearchToken,
  type SearchSuggestion,
} from "./git-tree-search-query";
import {
  HISTORY_ORDER_OPTIONS,
  ORDER_LABEL_KEYS,
  type GitTreeBranch,
  type Theme,
  type Translate,
} from "./git-tree-helpers";
import type { GitTreeStyles } from "./git-tree-styles";

export function GitTreeHistoryHeader({
  styles,
  theme,
  t,
  historyOrder,
  activeOrderLabel,
  orderMenuOpen,
  onToggleOrderMenu,
  onSelectOrder,
  rowCount,
  commitsHasMore,
  branchFilter,
  branchMenuOpen,
  onToggleBranchMenu,
  branchSearch,
  onChangeBranchSearch,
  filteredBranches,
  onSelectBranch,
  commitSearch,
  onChangeCommitSearch,
  onClearCommitSearch,
  searchActive,
  searchPending,
  searchError,
  searchResults,
  searchHasMore,
  searchLoadingMore,
  onLoadMoreSearch,
  searchTokens,
  onRemoveSearchToken,
  selectedCommit,
  onSelectSearchCommit,
  colorFor,
  laneByHash,
  userName,
  currentBranch,
  mineActive,
  recentActive,
  currentBranchActive,
  noMerges,
  firstParent,
  onlyMatches,
  canOnlyMatches,
  canNavigateMatches,
  onToggleMine,
  onToggleRecent,
  onSelectCurrentBranch,
  onToggleNoMerges,
  onToggleFirstParent,
  onToggleOnlyMatches,
  onNextMatch,
  onPreviousMatch,
}: {
  styles: GitTreeStyles;
  theme: Theme;
  t: Translate;
  historyOrder: GitHistoryOrder;
  activeOrderLabel: string;
  orderMenuOpen: boolean;
  onToggleOrderMenu: () => void;
  onSelectOrder: (order: GitHistoryOrder) => void;
  rowCount: number;
  commitsHasMore: boolean;
  branchFilter: string | null;
  branchMenuOpen: boolean;
  onToggleBranchMenu: () => void;
  branchSearch: string;
  onChangeBranchSearch: (value: string) => void;
  filteredBranches: GitTreeBranch[];
  onSelectBranch: (branch: string | null) => void;
  commitSearch: string;
  onChangeCommitSearch: (value: string) => void;
  onClearCommitSearch: () => void;
  searchActive: boolean;
  searchPending: boolean;
  searchError: string | null;
  searchResults: GitCommit[];
  searchHasMore: boolean;
  searchLoadingMore: boolean;
  onLoadMoreSearch: () => void;
  searchTokens: ParsedSearchToken[];
  onRemoveSearchToken: (rawToken: string) => void;
  selectedCommit: GitCommit | null;
  onSelectSearchCommit: (commit: GitCommit) => void;
  colorFor: (slot: number) => string;
  laneByHash: Map<string, number>;
  userName: string | null;
  currentBranch: string | null;
  mineActive: boolean;
  recentActive: boolean;
  currentBranchActive: boolean;
  noMerges: boolean;
  firstParent: boolean;
  onlyMatches: boolean;
  canOnlyMatches: boolean;
  canNavigateMatches: boolean;
  onToggleMine: () => void;
  onToggleRecent: () => void;
  onSelectCurrentBranch: () => void;
  onToggleNoMerges: () => void;
  onToggleFirstParent: () => void;
  onToggleOnlyMatches: () => void;
  onNextMatch: () => void;
  onPreviousMatch: () => void;
}) {
  const [branchAnchorHeight, setBranchAnchorHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeFilterTokens = searchTokens.filter((token) => {
    if (token.kind === "text") return false;
    if (
      token.kind === "author" &&
      mineActive &&
      userName &&
      token.value.toLowerCase() === userName.toLowerCase()
    ) {
      return false;
    }
    if (token.kind === "after" && recentActive && token.value.toLowerCase() === "7d") {
      return false;
    }
    return true;
  });
  const textTokens = searchTokens.filter((token) => token.kind === "text").map((token) => token.value);
  const suggestions = searchFocused ? getSearchSuggestions(commitSearch) : [];
  const suggestionsOpen = suggestions.length > 0;
  const safeSuggestionIndex = suggestionsOpen
    ? Math.min(suggestionIndex, suggestions.length - 1)
    : 0;
  const showSearchPanel = suggestionsOpen || searchActive;

  useEffect(() => {
    setSuggestionIndex(0);
  }, [commitSearch, searchFocused]);

  useEffect(
    () => () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    },
    [],
  );

  const clearSearchBlurTimer = () => {
    if (!blurTimerRef.current) return;
    clearTimeout(blurTimerRef.current);
    blurTimerRef.current = null;
  };
  const handleSearchFocus = () => {
    clearSearchBlurTimer();
    setSearchFocused(true);
  };
  const handleSearchBlur = () => {
    clearSearchBlurTimer();
    blurTimerRef.current = setTimeout(() => {
      blurTimerRef.current = null;
      setSearchFocused(false);
    }, 180);
  };
  const acceptSuggestion = (suggestion: SearchSuggestion) => {
    clearSearchBlurTimer();
    onChangeCommitSearch(applySearchSuggestion(commitSearch, suggestion));
    setSuggestionIndex(0);
    setSearchFocused(true);
    searchInputRef.current?.focus();
  };
  const handleSuggestionPress = (suggestion: SearchSuggestion) => {
    acceptSuggestion(suggestion);
  };

  return (
    <View
      style={styles.graphHeaderSection}
      onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
    >
      <View style={styles.graphHeader}>
        <Text style={styles.sectionTitle}>{t("historyTitle")}</Text>
        <View style={styles.graphHeaderActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("sortHistoryLabel")}
            accessibilityState={{ expanded: orderMenuOpen }}
            onPress={onToggleOrderMenu}
            style={styles.sortButton}
          >
            <Icon name="ArrowUpDown" size={13} color={theme.colors.foregroundMuted} />
            <Text numberOfLines={1} style={styles.sortButtonText}>
              {activeOrderLabel}
            </Text>
            <Icon
              name={orderMenuOpen ? "ChevronUp" : "ChevronDown"}
              size={13}
              color={theme.colors.foregroundMuted}
            />
          </Pressable>
          <View style={styles.sectionCount}>
            <Text style={styles.sectionCountText}>
              {rowCount}
              {commitsHasMore ? "+" : ""}
            </Text>
          </View>
        </View>
      </View>

      {orderMenuOpen ? (
        <View style={styles.sortDropdown}>
          {HISTORY_ORDER_OPTIONS.map((option) => {
            const active = option === historyOrder;
            const label = t(ORDER_LABEL_KEYS[option]);
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityLabel={t("sortHistoryOption", { option: label })}
                onPress={() => onSelectOrder(option)}
                style={[styles.sortOption, active ? styles.branchOptionActive : null]}
              >
                <Text
                  style={[
                    styles.sortOptionText,
                    active ? styles.branchOptionNameActive : null,
                  ]}
                >
                  {label}
                </Text>
                {active ? <Icon name="Check" size={14} color={theme.colors.accent} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.toolsRow}>
      <View style={[styles.branchSelectWrap, branchMenuOpen ? { zIndex: 45 } : null]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("selectBranchLabel")}
          accessibilityState={{ expanded: branchMenuOpen }}
          onPress={onToggleBranchMenu}
          onLayout={(event) => setBranchAnchorHeight(event.nativeEvent.layout.height)}
          style={styles.branchSelectButton}
        >
          <Icon
            name="GitBranch"
            size={14}
            color={branchFilter ? theme.colors.accent : theme.colors.foregroundMuted}
          />
          <Text numberOfLines={1} style={styles.branchSelectText}>
            {branchFilter ?? t("allBranches")}
          </Text>
          <Icon
            name={branchMenuOpen ? "ChevronUp" : "ChevronDown"}
            size={14}
            color={theme.colors.foregroundMuted}
          />
        </Pressable>

        {branchMenuOpen ? (
          <View
            style={[
              styles.branchDropdown,
              { top: (branchAnchorHeight || 34) + 6 },
            ]}
          >
            <View style={styles.searchRow}>
              <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
              <TextInput
                value={branchSearch}
                onChangeText={onChangeBranchSearch}
                placeholder={t("searchBranchPlaceholder")}
                placeholderTextColor={theme.colors.foregroundMuted}
                selectionColor={theme.colors.accent}
                style={styles.searchInput}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={t("searchBranchLabel")}
              />
              {branchSearch.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("clearBranchSearchLabel")}
                  onPress={() => onChangeBranchSearch("")}
                >
                  <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              style={{ maxHeight: 260 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("showAllBranchesLabel")}
                onPress={() => onSelectBranch(null)}
                style={[
                  styles.branchOption,
                  branchFilter === null ? styles.branchOptionActive : null,
                ]}
              >
                <View style={styles.branchOptionBody}>
                  <Text
                    style={[
                      styles.branchOptionName,
                      branchFilter === null ? styles.branchOptionNameActive : null,
                    ]}
                  >
                    {t("allBranches")}
                  </Text>
                </View>
                {branchFilter === null ? (
                  <Icon name="Check" size={14} color={theme.colors.accent} />
                ) : null}
              </Pressable>

              {filteredBranches.map((item) => {
                const active = branchFilter === item.name;
                return (
                  <Pressable
                    key={item.name}
                    accessibilityRole="button"
                    accessibilityLabel={t("filterBranchLabel", { name: item.name })}
                    onPress={() => onSelectBranch(item.name)}
                    style={[styles.branchOption, active ? styles.branchOptionActive : null]}
                  >
                    <View style={styles.branchOptionBody}>
                      <View style={styles.branchOptionNameRow}>
                        {item.current ? <View style={styles.branchDot} /> : null}
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.branchOptionName,
                            active ? styles.branchOptionNameActive : null,
                          ]}
                        >
                          {item.name}
                        </Text>
                      </View>
                      <Text numberOfLines={1} style={styles.branchOptionMeta}>
                        {item.upstream ? `${item.upstream} · ${item.hash}` : item.hash}
                      </Text>
                    </View>
                    {active ? <Icon name="Check" size={14} color={theme.colors.accent} /> : null}
                  </Pressable>
                );
              })}

              {filteredBranches.length === 0 ? (
                <Text style={styles.branchEmptyText}>
                  {t("noMatchingBranches", { query: branchSearch })}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        ) : null}
      </View>

      <View style={styles.commitSearchWrap}>
        <View style={styles.searchRow}>
          <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
          <TextInput
            ref={searchInputRef}
            value={commitSearch}
            onChangeText={onChangeCommitSearch}
            onFocus={handleSearchFocus}
            onBlur={handleSearchBlur}
            onKeyPress={(event) => {
              const key = event.nativeEvent.key;
              if (!suggestionsOpen) return;
              if (key === "ArrowDown" || key === "ArrowUp" || key === "Tab") {
                event.preventDefault?.();
                if (key === "ArrowDown") {
                  setSuggestionIndex((index) => (index + 1) % suggestions.length);
                } else if (key === "ArrowUp") {
                  setSuggestionIndex(
                    (index) => (index - 1 + suggestions.length) % suggestions.length,
                  );
                } else {
                  const suggestion = suggestions[safeSuggestionIndex];
                  if (suggestion) acceptSuggestion(suggestion);
                }
              } else if (key === "Escape") {
                setSearchFocused(false);
                searchInputRef.current?.blur();
              }
            }}
            placeholder={t("searchCommitsPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            selectionColor={theme.colors.accent}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel={t("searchCommitsLabel")}
            onSubmitEditing={() => {
              if (suggestionsOpen) {
                const suggestion = suggestions[safeSuggestionIndex];
                if (suggestion) {
                  acceptSuggestion(suggestion);
                  return;
                }
              }
              const first = searchResults[0];
              if (first) {
                clearSearchBlurTimer();
                setSearchFocused(false);
                searchInputRef.current?.blur();
                onSelectSearchCommit(first);
              }
            }}
          />
          {searchActive && canNavigateMatches ? (
            <View style={styles.searchNavButtons}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("searchPreviousMatch")}
                style={styles.searchNavButton}
                onPress={onPreviousMatch}
              >
                <Icon name="ArrowUp" size={13} color={theme.colors.foregroundMuted} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("searchNextMatch")}
                style={styles.searchNavButton}
                onPress={onNextMatch}
              >
                <Icon name="ArrowDown" size={13} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>
          ) : null}
          {commitSearch.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("clearCommitSearchLabel")}
              onPress={onClearCommitSearch}
            >
              <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.presetRow}
        accessibilityLabel={t("searchPresetLabel")}
      >
        {userName ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("searchPresetMine")}
            accessibilityState={{ selected: mineActive }}
            style={[styles.presetChip, mineActive ? styles.presetChipActive : null]}
            onPress={onToggleMine}
          >
            <Text
              style={[styles.presetChipText, mineActive ? styles.presetChipTextActive : null]}
            >
              {t("searchPresetMine")}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("searchPresetLast7Days")}
          accessibilityState={{ selected: recentActive }}
          style={[styles.presetChip, recentActive ? styles.presetChipActive : null]}
          onPress={onToggleRecent}
        >
          <Text style={[styles.presetChipText, recentActive ? styles.presetChipTextActive : null]}>
            {t("searchPresetLast7Days")}
          </Text>
        </Pressable>
        {currentBranch ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("searchPresetCurrentBranch")}
            accessibilityState={{ selected: currentBranchActive }}
            style={[styles.presetChip, currentBranchActive ? styles.presetChipActive : null]}
            onPress={onSelectCurrentBranch}
          >
            <Text
              style={[
                styles.presetChipText,
                currentBranchActive ? styles.presetChipTextActive : null,
              ]}
            >
              {t("searchPresetCurrentBranch")}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("searchPresetNoMerges")}
          accessibilityState={{ selected: noMerges }}
          style={[styles.presetChip, noMerges ? styles.presetChipActive : null]}
          onPress={onToggleNoMerges}
        >
          <Text style={[styles.presetChipText, noMerges ? styles.presetChipTextActive : null]}>
            {t("searchPresetNoMerges")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("searchPresetFirstParent")}
          accessibilityState={{ selected: firstParent }}
          style={[styles.presetChip, firstParent ? styles.presetChipActive : null]}
          onPress={onToggleFirstParent}
        >
          <Text style={[styles.presetChipText, firstParent ? styles.presetChipTextActive : null]}>
            {t("searchPresetFirstParent")}
          </Text>
        </Pressable>
        {searchActive && canOnlyMatches ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("searchOnlyMatches")}
            accessibilityState={{ selected: onlyMatches }}
            style={[styles.presetChip, onlyMatches ? styles.presetChipActive : null]}
            onPress={onToggleOnlyMatches}
          >
            <Text style={[styles.presetChipText, onlyMatches ? styles.presetChipTextActive : null]}>
              {t("searchOnlyMatches")}
            </Text>
          </Pressable>
        ) : null}
        {activeFilterTokens.length > 0 ? <View style={styles.filterDivider} /> : null}
        {activeFilterTokens.map((token, index) => (
          <Pressable
            key={`${token.raw}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={t("searchRemoveFilterLabel", { filter: token.raw })}
            style={styles.activeFilterChip}
            onPress={() => onRemoveSearchToken(token.raw)}
          >
            <Text numberOfLines={1} style={styles.activeFilterChipText}>
              {token.raw}
            </Text>
            <Icon name="X" size={11} color={theme.colors.accent} />
          </Pressable>
        ))}
      </ScrollView>
      {showSearchPanel ? (
        <View
          style={[
            styles.searchResults,
            { top: headerHeight > 0 ? headerHeight + 6 : 0 },
          ]}
        >
          {suggestionsOpen ? (
            <>
              <Text style={styles.searchSummary}>{t("searchSuggestionsLabel")}</Text>
              <ScrollView
                style={{ maxHeight: 300 }}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
              >
                {suggestions.map((suggestion, index) => {
                  const selected = index === safeSuggestionIndex;
                  return (
                    <Pressable
                      key={suggestion.id}
                      accessibilityRole="button"
                      accessibilityLabel={t("searchSuggestionInsertLabel", {
                        suggestion: suggestion.insert,
                      })}
                      accessibilityState={{ selected }}
                      onPress={() => handleSuggestionPress(suggestion)}
                      style={[
                        styles.searchSuggestionRow,
                        selected ? styles.branchOptionActive : null,
                      ]}
                    >
                      <View style={styles.searchSuggestionBody}>
                        <Text numberOfLines={1} style={styles.searchSuggestionToken}>
                          {suggestion.label}
                        </Text>
                        <Text style={styles.searchSuggestionDescription}>
                          {t(suggestion.descriptionKey)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          ) : searchPending ? (
            <Text style={styles.searchSummary}>{t("searchingHistory")}</Text>
          ) : searchError ? (
            <Text style={styles.branchEmptyText}>{searchError}</Text>
          ) : searchResults.length === 0 ? (
            <Text style={styles.branchEmptyText}>
              {t("noMatchingCommits", { query: commitSearch })}
            </Text>
          ) : (
            <>
              <Text style={styles.searchSummary}>
                {searchResults.length === 1
                  ? t("foundCommitOne", { count: searchResults.length })
                  : t("foundCommits", { count: searchResults.length })}
              </Text>
              <ScrollView
                style={{ maxHeight: 260 }}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
              >
                {searchResults.map((commit) => {
                  const active = selectedCommit?.fullHash === commit.fullHash;
                  return (
                    <Pressable
                      key={commit.fullHash}
                      accessibilityRole="button"
                      accessibilityLabel={t("selectCommitLabel", {
                        hash: commit.hash,
                        subject: commit.subject,
                      })}
                      onPress={() => {
                        clearSearchBlurTimer();
                        setSearchFocused(false);
                        searchInputRef.current?.blur();
                        onSelectSearchCommit(commit);
                      }}
                      style={[styles.searchResultRow, active ? styles.branchOptionActive : null]}
                    >
                      <View
                        style={[
                          styles.searchResultDot,
                          {
                            backgroundColor: colorFor(
                              laneByHash.get(commit.fullHash) ?? 0,
                            ),
                          },
                        ]}
                      />
                      <View style={styles.searchResultBody}>
                        <Text numberOfLines={1} style={styles.searchResultTitle}>
                          {highlightSegments(commit.subject, textTokens).map((segment, index) =>
                            segment.matched ? (
                              <Text key={index} style={styles.searchResultHighlight}>
                                {segment.text}
                              </Text>
                            ) : (
                              segment.text
                            ),
                          )}
                        </Text>
                        {commit.body ? (
                          <Text numberOfLines={1} style={styles.searchResultSnippet}>
                            {highlightSegments(
                              commit.body.split("\n").join(" · "),
                              textTokens,
                            ).map((segment, index) =>
                              segment.matched ? (
                                <Text key={index} style={styles.searchResultHighlight}>
                                  {segment.text}
                                </Text>
                              ) : (
                                segment.text
                              ),
                            )}
                          </Text>
                        ) : null}
                        <Text numberOfLines={1} style={styles.searchResultMeta}>
                          {commit.hash} · {commit.author} · {commit.date}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {searchHasMore ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("searchLoadMore")}
                  style={styles.searchLoadMoreButton}
                  disabled={searchLoadingMore}
                  onPress={onLoadMoreSearch}
                >
                  <Text style={styles.searchLoadMoreText}>
                    {searchLoadingMore ? t("searchLoadingMore") : t("searchLoadMore")}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}
