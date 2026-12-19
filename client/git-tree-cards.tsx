import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import type { GitCommit } from "../shared/git-tree";
import { RefBadge } from "./git-tree-graph-row";
import {
  LANGUAGE_OPTIONS,
  breakHashLines,
  statusColor,
  type Theme,
  type Translate,
} from "./git-tree-helpers";
import type { GitTreeStyles } from "./git-tree-styles";
import {
  LANGUAGE_NAMES,
  LANGUAGE_SHORT_LABELS,
  type LanguagePreference,
  type SupportedLanguage,
} from "./i18n";

export function GitTreeDetailsCard({
  styles,
  theme,
  t,
  selectedCommit,
  selectedColor,
  selectedMergeColor,
  selectedIsMerge,
  selectedIsBranchCommit,
  localBranches,
}: {
  styles: GitTreeStyles;
  theme: Theme;
  t: Translate;
  selectedCommit: GitCommit | null;
  selectedColor: string;
  selectedMergeColor: string;
  selectedIsMerge: boolean;
  selectedIsBranchCommit: boolean;
  localBranches: Set<string>;
}) {
  return selectedCommit ? (
    <View style={styles.card}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text style={styles.sectionTitle}>{t("selectedCommit")}</Text>
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: selectedColor,
          }}
        />
      </View>

      {selectedIsMerge || selectedIsBranchCommit ? (
        <View style={styles.typeBadgeRow}>
          {selectedIsMerge ? (
            <View style={[styles.typeBadge, { borderColor: selectedMergeColor }]}>
              <Text style={[styles.typeBadgeText, { color: selectedMergeColor }]}>
                {t("mergeCommit")}
              </Text>
            </View>
          ) : null}
          {selectedIsBranchCommit ? (
            <View style={styles.typeBadge}>
              <Text style={styles.typeBadgeText}>{t("branchCommit")}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.detailsTitle}>{selectedCommit.subject}</Text>
      {selectedCommit.refs.length > 0 ? (
        <View style={styles.refsWrap}>
          {selectedCommit.refs.map((refName) => (
            <RefBadge
              key={refName}
              refName={refName}
              theme={theme}
              laneColor={selectedColor}
              localBranches={localBranches}
              full
            />
          ))}
        </View>
      ) : null}
      {selectedCommit.body ? (
        <View style={{ gap: 5 }}>
          <Text style={styles.metaLabel}>{t("messageLabel")}</Text>
          <View style={styles.bodyBox}>
            <Text selectable style={styles.bodyText}>
              {selectedCommit.body}
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.metaRow}>
        <Text style={styles.metaLabel}>{t("hashLabel")}</Text>
        <Text style={styles.hashShort} selectable>
          {selectedCommit.hash}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Text style={styles.metaLabel}>{t("fullHashLabel")}</Text>
        <Text style={styles.hashMono} selectable>
          {breakHashLines(selectedCommit.fullHash)}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Text style={styles.metaLabel}>{t("authorLabel")}</Text>
        <Text style={styles.metaValue}>{selectedCommit.author}</Text>
      </View>
      <View style={styles.metaRow}>
        <Text style={styles.metaLabel}>{t("dateLabel")}</Text>
        <Text style={styles.metaValue}>{selectedCommit.date}</Text>
      </View>
      {selectedCommit.parents.length > 0 ? (
        <View style={{ gap: 5 }}>
          <Text style={styles.metaLabel}>{t("parentsLabel")}</Text>
          <View style={styles.chipsWrap}>
            {selectedCommit.parents.map((parent) => (
              <View key={parent} style={styles.hashChip}>
                <Text style={styles.hashChipText}>{parent.slice(0, 7)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  ) : null;
}

export function GitTreeChangesCard({
  styles,
  theme,
  t,
  status,
}: {
  styles: GitTreeStyles;
  theme: Theme;
  t: Translate;
  status: { code: string; path: string }[];
}) {
  return (
    <View style={styles.card}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text style={styles.sectionTitle}>{t("changesTitle")}</Text>
        <View style={styles.sectionCount}>
          <Text style={styles.sectionCountText}>{status.length}</Text>
        </View>
      </View>
      {status.length === 0 ? (
        <View style={styles.cleanRow}>
          <View style={styles.cleanIconBadge}>
            <Icon name="Check" size={14} color={theme.colors.statusSuccess} />
          </View>
          <Text style={styles.cleanText}>{t("cleanWorktree")}</Text>
        </View>
      ) : (
        <>
          {status.slice(0, 100).map((entry, index) => (
            <View key={`${entry.code}-${entry.path}-${index}`} style={styles.statusRow}>
              <Text style={[styles.statusCode, { color: statusColor(entry.code, theme) }]}>
                {entry.code}
              </Text>
              <Text numberOfLines={2} style={styles.statusPath}>
                {entry.path}
              </Text>
            </View>
          ))}
          {status.length > 100 ? (
            <Text style={styles.mutedText}>
              {t("moreChanges", { count: status.length - 100 })}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

export function GitTreeHeaderCard({
  styles,
  theme,
  t,
  workspace,
  repoRoot,
  isGitRepo,
  branchLabel,
  rowCount,
  commitsHasMore,
  statusCount,
  branchCount,
  effectiveLanguage,
  languageMenuOpen,
  refreshing,
  onOpenLanguage,
  onOpenRescue,
  onRefresh,
}: {
  styles: GitTreeStyles;
  theme: Theme;
  t: Translate;
  workspace: { name: string; directory: string };
  repoRoot: string | null | undefined;
  isGitRepo: boolean | undefined;
  branchLabel: string;
  rowCount: number;
  commitsHasMore: boolean;
  statusCount: number;
  branchCount: number;
  effectiveLanguage: SupportedLanguage;
  languageMenuOpen: boolean;
  refreshing: boolean;
  onOpenLanguage: () => void;
  onOpenRescue: () => void;
  onRefresh: () => void;
}) {
  return (
    <View style={styles.headerCard}>
      <View style={styles.headerTop}>
        <View style={styles.iconBadge}>
          <Icon name="GitBranch" size={20} color={theme.colors.accent} />
        </View>
        <View style={styles.headerMain}>
          <Text style={styles.title}>Git Tree</Text>
          <Text numberOfLines={1} style={styles.subtitle}>
            {workspace.name} · {repoRoot ?? workspace.directory}
          </Text>
        </View>
        {isGitRepo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("rescueButton")}
            style={styles.rescueButton}
            onPress={onOpenRescue}
          >
            <Icon name="History" size={13} color={theme.colors.foregroundMuted} />
            <Text numberOfLines={1} style={styles.rescueButtonText}>
              {t("rescueButton")}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("languageLabel")}
          accessibilityState={{ expanded: languageMenuOpen }}
          style={styles.languageButton}
          onPress={onOpenLanguage}
        >
          <Icon name="Languages" size={13} color={theme.colors.foregroundMuted} />
          <Text numberOfLines={1} style={styles.languageButtonText}>
            {LANGUAGE_SHORT_LABELS[effectiveLanguage]}
          </Text>
          <Icon name="ChevronDown" size={13} color={theme.colors.foregroundMuted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("refreshLabel")}
          style={styles.refreshButton}
          onPress={onRefresh}
        >
          <Text style={styles.refreshText}>
            {refreshing ? t("refreshing") : t("refresh")}
          </Text>
        </Pressable>
      </View>

      {isGitRepo ? (
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <View style={[styles.statDot, { backgroundColor: theme.colors.accent }]} />
            <View style={styles.statText}>
              <Text style={styles.statLabel}>{t("currentBranch")}</Text>
              <Text numberOfLines={1} style={styles.statValue}>
                {branchLabel}
              </Text>
            </View>
          </View>
          <View style={styles.statCard}>
            <View style={[styles.statDot, { backgroundColor: theme.colors.statusSuccess }]} />
            <View style={styles.statText}>
              <Text style={styles.statLabel}>{t("commits")}</Text>
              <Text style={styles.statValue}>
                {rowCount}
                {commitsHasMore ? "+" : ""}
              </Text>
            </View>
          </View>
          <View style={styles.statCard}>
            <View style={[styles.statDot, { backgroundColor: theme.colors.statusWarning }]} />
            <View style={styles.statText}>
              <Text style={styles.statLabel}>{t("changesTitle")}</Text>
              <Text style={styles.statValue}>{statusCount}</Text>
            </View>
          </View>
          <View style={styles.statCard}>
            <View style={[styles.statDot, { backgroundColor: theme.colors.foregroundMuted }]} />
            <View style={styles.statText}>
              <Text style={styles.statLabel}>{t("branches")}</Text>
              <Text style={styles.statValue}>{branchCount}</Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function GitTreeLanguageOverlay({
  styles,
  theme,
  t,
  language,
  appLanguage,
  onClose,
  onSelectLanguage,
}: {
  styles: GitTreeStyles;
  theme: Theme;
  t: Translate;
  language: LanguagePreference;
  appLanguage: SupportedLanguage;
  onClose: () => void;
  onSelectLanguage: (language: LanguagePreference) => void;
}) {
  return (
    <View style={styles.languageOverlay}>
      <Pressable
        accessible={false}
        style={styles.languageBackdrop}
        onPress={onClose}
      />
      <View style={styles.languageDialog}>
        <View style={styles.languageDialogHeader}>
          <Icon name="Languages" size={18} color={theme.colors.foreground} />
          <Text style={styles.languageDialogTitle} numberOfLines={1}>
            {t("languageTitle")}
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
          style={styles.languageOptionsScroll}
          contentContainerStyle={styles.languageOptions}
          keyboardShouldPersistTaps="handled"
        >
          {LANGUAGE_OPTIONS.map((option) => {
            const active = language === option;
            const label =
              option === "app"
                ? t("languageAppOption", { language: LANGUAGE_NAMES[appLanguage] })
                : LANGUAGE_NAMES[option];
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={() => onSelectLanguage(option)}
                style={[styles.languageOption, active ? styles.languageOptionActive : null]}
              >
                <Text
                  style={[
                    styles.languageOptionText,
                    active ? styles.languageOptionTextActive : null,
                  ]}
                >
                  {label}
                </Text>
                {active ? <Icon name="Check" size={16} color={theme.colors.accent} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
