import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { GitCommit, GitHistoryOrder } from "../shared/git-tree";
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
  visibleSearchResults,
  searchHasMore,
  selectedCommit,
  onSelectSearchCommit,
  colorFor,
  laneByHash,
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
  visibleSearchResults: GitCommit[];
  searchHasMore: boolean;
  selectedCommit: GitCommit | null;
  onSelectSearchCommit: (commit: GitCommit) => void;
  colorFor: (slot: number) => string;
  laneByHash: Map<string, number>;
}) {
  const [branchAnchorHeight, setBranchAnchorHeight] = useState(0);
  const [searchAnchorHeight, setSearchAnchorHeight] = useState(0);

  return (
    <View style={styles.graphHeaderSection}>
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

      <View style={[styles.commitSearchWrap, searchActive ? { zIndex: 40 } : null]}>
        <View
          style={styles.searchRow}
          onLayout={(event) => setSearchAnchorHeight(event.nativeEvent.layout.height)}
        >
          <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
          <TextInput
            value={commitSearch}
            onChangeText={onChangeCommitSearch}
            placeholder={t("searchCommitsPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            selectionColor={theme.colors.accent}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel={t("searchCommitsLabel")}
            onSubmitEditing={() => {
              const first = searchResults[0];
              if (first) onSelectSearchCommit(first);
            }}
          />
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

        {searchActive ? (
          <View
            style={[
              styles.searchResults,
              { top: (searchAnchorHeight || 34) + 6 },
            ]}
          >
            {searchPending ? (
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
                  {searchHasMore || searchResults.length > visibleSearchResults.length
                    ? t("shownMatchesMore", {
                        shown: visibleSearchResults.length,
                        total: searchResults.length,
                      })
                    : searchResults.length === 1
                      ? t("foundCommitOne", { count: searchResults.length })
                      : t("foundCommits", { count: searchResults.length })}
                </Text>
                <ScrollView
                  style={{ maxHeight: 260 }}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                >
                  {visibleSearchResults.map((commit) => {
                    const active = selectedCommit?.fullHash === commit.fullHash;
                    return (
                      <Pressable
                        key={commit.fullHash}
                        accessibilityRole="button"
                        accessibilityLabel={t("selectCommitLabel", {
                          hash: commit.hash,
                          subject: commit.subject,
                        })}
                        onPress={() => onSelectSearchCommit(commit)}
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
                            {commit.subject}
                          </Text>
                          {commit.body ? (
                            <Text numberOfLines={1} style={styles.searchResultSnippet}>
                              {commit.body.split("\n").join(" · ")}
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
              </>
            )}
          </View>
        ) : null}
      </View>
      </View>
    </View>
  );
}
