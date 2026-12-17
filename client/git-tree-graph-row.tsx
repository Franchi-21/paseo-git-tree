import { memo, useEffect, useRef } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import type { GitCommit } from "../shared/git-tree";
import { mergeBranchColorSlot, type GraphRow } from "./graph-layout";
import {
  JUMP_HIGHLIGHT_MS,
  refBranchName,
  type Theme,
  type Translate,
} from "./git-tree-helpers";

function refAppearance(
  ref: string,
  theme: Theme,
  laneColor: string,
  localBranches: Set<string>,
) {
  if (ref.startsWith("HEAD -> ") || ref === "HEAD") {
    return {
      label: ref.replace("HEAD -> ", "HEAD → "),
      background: theme.colors.accent,
      foreground: theme.colors.accentForeground,
      border: theme.colors.accent,
    };
  }
  if (ref.startsWith("tag: ")) {
    return {
      label: ref.slice(5),
      background: theme.colors.surface2,
      foreground: theme.colors.statusWarning,
      border: theme.colors.statusWarning,
    };
  }
  if (localBranches.has(refBranchName(ref))) {
    return {
      label: ref,
      background: theme.colors.surface2,
      foreground: laneColor,
      border: laneColor,
    };
  }
  return {
    label: ref,
    background: theme.colors.surface2,
    foreground: theme.colors.foregroundMuted,
    border: theme.colors.border,
  };
}

export function RefBadge({
  refName,
  theme,
  laneColor,
  localBranches,
  full = false,
}: {
  refName: string;
  theme: Theme;
  laneColor: string;
  localBranches: Set<string>;
  full?: boolean;
}) {
  const appearance = refAppearance(refName, theme, laneColor, localBranches);
  return (
    <View
      style={{
        maxWidth: full ? undefined : 220,
        flexShrink: full ? undefined : 1,
        minWidth: 0,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        borderWidth: 1,
        backgroundColor: appearance.background,
        borderColor: appearance.border,
      }}
    >
      <Text
        numberOfLines={full ? undefined : 1}
        ellipsizeMode="tail"
        style={{
          color: appearance.foreground,
          fontSize: theme.fontSize?.sm ? Math.max(10, theme.fontSize.sm - 1) : 11,
          fontWeight: "600",
        }}
      >
        {appearance.label}
      </Text>
    </View>
  );
}

export const GraphRowView = memo(function GraphRowView({
  row,
  rowHeight,
  laneWidth,
  graphWidth,
  showGraph,
  theme,
  palette,
  selected,
  highlighted,
  highlightNonce,
  reduceMotion,
  matched,
  searchActive,
  monoFont,
  localBranches,
  t,
  rtl,
  onSelect,
}: {
  row: GraphRow;
  rowHeight: number;
  laneWidth: number;
  graphWidth: number;
  showGraph: boolean;
  theme: Theme;
  palette: string[];
  selected: boolean;
  highlighted: boolean;
  highlightNonce: number;
  reduceMotion: boolean;
  matched: boolean;
  searchActive: boolean;
  monoFont: string;
  localBranches: Set<string>;
  t: Translate;
  rtl: boolean;
  onSelect: (commit: GitCommit) => void;
}) {
  const colorFor = (slot: number) =>
    palette[((slot % palette.length) + palette.length) % palette.length] ?? theme.colors.accent;
  const { commit, lane, segments } = row;
  const nodeColor = colorFor(lane);
  const mergeColor = colorFor(mergeBranchColorSlot(row) ?? lane);
  const highlightProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!highlighted) {
      highlightProgress.stopAnimation();
      highlightProgress.setValue(0);
      return;
    }
    highlightProgress.setValue(1);
    if (reduceMotion) return;
    const animation = Animated.timing(highlightProgress, {
      toValue: 0,
      duration: JUMP_HIGHLIGHT_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [highlighted, highlightNonce, reduceMotion, highlightProgress]);
  const centerX = lane * laneWidth + laneWidth / 2;
  const centerY = rowHeight / 2;
  const thickness = 2.5;
  const visibleRefs = commit.refs.slice(0, 3);
  const hiddenRefs = commit.refs.length - visibleRefs.length;
  const isMerge = commit.parents.length > 1;
  const bodyPreview = commit.body ? commit.body.split("\n").join(" · ") : "";

  const dimmed = searchActive && !matched && !selected;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("commitLabel", { hash: commit.hash, subject: commit.subject })}
      onPress={() => onSelect(commit)}
      style={[
        {
          height: rowHeight,
          flexDirection: "row",
          alignItems: "stretch",
        },
        selected || (searchActive && matched) ? { backgroundColor: theme.colors.surface2 } : null,
        dimmed ? { opacity: 0.3 } : null,
      ]}
    >
      {highlighted ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 4,
              right: 4,
              top: 1,
              bottom: 1,
              borderRadius: 8,
              backgroundColor: nodeColor,
              opacity: highlightProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.16],
              }),
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 4,
              right: 4,
              top: 1,
              bottom: 1,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: nodeColor,
              opacity: highlightProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.6],
              }),
            }}
          />
        </>
      ) : null}
      {selected ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 4,
            right: 4,
            top: 1,
            bottom: 1,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.accent,
          }}
        />
      ) : null}
      {showGraph ? (
        <View style={{ width: graphWidth, height: rowHeight }}>
          {segments.map((segment, index) => {
            const x1 = segment.from.lane * laneWidth + laneWidth / 2;
            const y1 = segment.from.y * rowHeight;
            const x2 = segment.to.lane * laneWidth + laneWidth / 2;
            const y2 = segment.to.y * rowHeight;
            const color = colorFor(segment.color);
            if (Math.abs(x1 - x2) < 0.01) {
              const top = Math.min(y1, y2);
              const height = Math.abs(y2 - y1);
              return (
                <View
                  key={`segment-${index}`}
                  style={{
                    position: "absolute",
                    left: x1 - thickness / 2,
                    top,
                    width: thickness,
                    height,
                    borderRadius: thickness,
                    backgroundColor: color,
                  }}
                />
              );
            }
            const dx = x2 - x1;
            const dy = y2 - y1;
            const length = Math.hypot(dx, dy);
            const angle = Math.atan2(dy, dx);
            return (
              <View
                key={`segment-${index}`}
                style={{
                  position: "absolute",
                  left: (x1 + x2) / 2 - length / 2,
                  top: (y1 + y2) / 2 - thickness / 2,
                  width: length,
                  height: thickness,
                  borderRadius: thickness,
                  backgroundColor: color,
                  transform: [{ rotate: `${angle}rad` }],
                }}
              />
            );
          })}

          <View
            style={{
              position: "absolute",
              left: centerX - 8,
              top: centerY - 8,
              width: 16,
              height: 16,
              borderRadius: 8,
              borderWidth: 2,
              borderColor: nodeColor,
              backgroundColor: selected ? theme.colors.surface2 : theme.colors.surface1,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: centerX - 4,
              top: centerY - 4,
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: nodeColor,
            }}
          />
        </View>
      ) : null}

      <View
        style={{
          flex: 1,
          justifyContent: "center",
          paddingLeft: showGraph ? (rtl ? 10 : 0) : rtl ? 10 : 12,
          paddingRight: showGraph ? (rtl ? 0 : 10) : rtl ? 12 : 10,
          gap: 1,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            overflow: "hidden",
          }}
        >
          {isMerge ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: mergeColor,
                backgroundColor: theme.colors.surface2,
              }}
            >
              <Text
                style={{
                  color: mergeColor,
                  fontSize: theme.fontSize?.sm ? Math.max(10, theme.fontSize.sm - 1) : 11,
                  fontWeight: "700",
                }}
              >
                {t("mergeBadge")}
              </Text>
            </View>
          ) : null}
          {visibleRefs.map((refName) => (
            <RefBadge
              key={refName}
              refName={refName}
              theme={theme}
              laneColor={nodeColor}
              localBranches={localBranches}
            />
          ))}
          {hiddenRefs > 0 ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 4,
                backgroundColor: theme.colors.surface2,
              }}
            >
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: theme.fontSize?.sm ? Math.max(10, theme.fontSize.sm - 1) : 11,
                }}
              >
                +{hiddenRefs}
              </Text>
            </View>
          ) : null}
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              color: theme.colors.foreground,
              fontSize: theme.fontSize?.base ?? 14,
              fontWeight: selected ? "600" : "500",
            }}
          >
            {commit.subject}
          </Text>
        </View>

        {bodyPreview ? (
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: theme.fontSize?.sm ? Math.max(10, theme.fontSize.sm - 1) : 11,
            }}
          >
            {bodyPreview}
          </Text>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Text
            style={{
              fontFamily: monoFont,
              color: nodeColor,
              fontSize: theme.fontSize?.sm ? Math.max(10, theme.fontSize.sm - 1) : 11,
              fontWeight: "600",
              writingDirection: "ltr",
            }}
          >
            {commit.hash}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              color: theme.colors.foregroundMuted,
              fontSize: theme.fontSize?.sm ? Math.max(10, theme.fontSize.sm - 1) : 11,
            }}
          >
            {commit.author} · {commit.date}
          </Text>
        </View>
      </View>

      <View
        style={{
          position: "absolute",
          left: rtl ? 0 : graphWidth,
          right: rtl ? graphWidth : 0,
          bottom: 0,
          height: 1,
          backgroundColor: theme.colors.border,
          opacity: 0.6,
        }}
      />
    </Pressable>
  );
});
