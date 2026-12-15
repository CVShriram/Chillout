import {
  Tabs,
  TabList,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
  TabListProps,
} from "expo-router/ui";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";

import { ThemedText } from "./themed-text";
import { ThemedView } from "./themed-view";
import { MaxContentWidth, Spacing } from "@/constants/theme";

export default function AppTabs() {
  const { width } = useWindowDimensions();
  const compact = width < 860;

  return (
    <Tabs>
      <TabSlot style={styles.slot} />

      <TabList asChild>
        <CustomTabList compact={compact}>
          <TabTrigger name="home" href="/" asChild>
            <TabButton compact={compact}>Home</TabButton>
          </TabTrigger>

          <TabTrigger name="explore" href="/explore" asChild>
            <TabButton compact={compact}>Explore</TabButton>
          </TabTrigger>

          <TabTrigger name="communities" href="/communities" asChild>
            <TabButton compact={compact}>Communities</TabButton>
          </TabTrigger>

          <TabTrigger name="create" href="/create" asChild>
            <TabButton compact={compact}>Create</TabButton>
          </TabTrigger>

          <TabTrigger name="my-hangouts" href="/my-hangouts" asChild>
            <TabButton compact={compact}>My Hangouts</TabButton>
          </TabTrigger>

          <TabTrigger name="profile" href="/profile" asChild>
            <TabButton compact={compact}>Profile</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({
  children,
  isFocused,
  ref: _ignoredRef,
  compact,
  ...props
}: TabTriggerSlotProps & { compact?: boolean }) {
  void _ignoredRef;

  return (
    <Pressable {...props} style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}>
      <ThemedView
        type={isFocused ? "backgroundSelected" : "backgroundElement"}
        style={[styles.tabButtonView, compact && styles.tabButtonViewCompact]}
      >
        <ThemedText
          type="small"
          themeColor={isFocused ? "text" : "textSecondary"}
          style={[styles.tabLabel, compact && styles.tabLabelCompact]}
          numberOfLines={1}
        >
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps & { compact?: boolean }) {
  const { compact, ...rest } = props;
  return (
    <View {...rest} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={[styles.innerContainer, compact && styles.innerContainerCompact]}>
        <ThemedText type="smallBold" style={[styles.brandText, compact && styles.brandTextCompact]}>
          CHILLOUT
        </ThemedText>
        <View style={[styles.links, compact && styles.linksCompact]}>{props.children}</View>
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1 },
  tabListContainer: {
    width: "100%",
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "transparent",
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.five,
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    maxWidth: MaxContentWidth,
    gap: Spacing.two,
  },
  innerContainerCompact: {
    flexDirection: "column",
    alignItems: "stretch",
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  brandText: { marginRight: "auto" },
  brandTextCompact: { marginRight: 0, textAlign: "center" },
  links: { flexDirection: "row", alignItems: "center", gap: Spacing.two, flexWrap: "wrap", justifyContent: "flex-end", flex: 1 },
  linksCompact: { justifyContent: "center", width: "100%" },
  pressable: { flexShrink: 0 },
  pressed: { opacity: 0.7 },
  tabButtonView: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Spacing.three,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  tabButtonViewCompact: { paddingHorizontal: 10, minHeight: 38 },
  tabLabel: { fontSize: 14, lineHeight: 18 },
  tabLabelCompact: { fontSize: 12, lineHeight: 16 },
});
