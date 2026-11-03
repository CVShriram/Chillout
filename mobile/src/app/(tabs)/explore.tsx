import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { apiFetch } from "@/lib/api";
import { parseServerDate } from "@/lib/date";
import { useViewerLocation } from "@/lib/location-context";

const CATEGORIES = [
  "All",
  "Coffee",
  "Football",
  "Cricket",
  "Beach",
  "Shopping",
  "Gaming",
  "Movies",
  "Sports",
];

const RADIUS_KM = 50;

type Activity = {
  id: number;
  title: string;
  description: string | null;
  activity_type: string;
  location_name: string | null;
  start_time: string | null;
  max_members: number;
  member_count: number;
  distance_km?: number | null;
};

function emojiForActivity(type: string) {
  const value = type.toLowerCase();

  if (value.includes("football")) return "⚽";
  if (value.includes("cricket")) return "🏏";
  if (value.includes("sport")) return "🏃";
  if (value.includes("beach")) return "🏖️";
  if (value.includes("coffee")) return "☕";
  if (value.includes("cafe")) return "☕";
  if (value.includes("shopping")) return "🛍️";
  if (value.includes("gaming")) return "🎮";
  if (value.includes("movie")) return "🎬";

  return "✨";
}

function formatDate(dateString: string | null) {
  if (!dateString) {
    return "Time to be decided";
  }

  const date = parseServerDate(dateString);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ExploreScreen() {
  const router = useRouter();
  const { viewerLocation } = useViewerLocation();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");

  const load = useCallback(
    async (activeCategory: string) => {
      setError("");

      try {
        let path: string;

        if (viewerLocation) {
          path =
            "/activities/nearby?latitude=" +
            viewerLocation.latitude +
            "&longitude=" +
            viewerLocation.longitude +
            "&radius_km=" +
            RADIUS_KM;
        } else {
          path = "/activities/";
        }

        if (activeCategory !== "All") {
          path +=
            (path.includes("?") ? "&" : "?") +
            "activity_type=" +
            encodeURIComponent(activeCategory);
        }

        const data = await apiFetch<Activity[]>(path, { auth: false });

        setActivities(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not connect to the server."
        );
      }
    },
    [viewerLocation]
  );

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);

      await load(category);

      if (active) {
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, viewerLocation?.latitude, viewerLocation?.longitude]);

  const refresh = useCallback(async () => {
    setRefreshing(true);

    try {
      await load(category);
    } finally {
      setRefreshing(false);
    }
  }, [category, load]);

  const plans = useMemo(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      return activities;
    }

    return activities.filter((plan) =>
      `${plan.title} ${plan.activity_type} ${plan.location_name ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [activities, query]);

  function openPlan(plan: Activity) {
    router.push({
      pathname: "/activity/[id]",
      params: { id: String(plan.id) },
    });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor="#171717"
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>DISCOVER</Text>
            <Text style={styles.title}>Explore</Text>
            <Text style={styles.subtitle}>
              Find plans worth leaving home for.
            </Text>
          </View>
          <View style={styles.headerMark}>
            <Text style={styles.headerMarkText}>H</Text>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search plans, places, activities"
            placeholderTextColor="#9A968F"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery("")} activeOpacity={0.7}>
              <Text style={styles.searchClear}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {CATEGORIES.map((categoryName) => {
            const active = category === categoryName;

            return (
              <TouchableOpacity
                key={categoryName}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setCategory(categoryName)}
                activeOpacity={0.8}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {categoryName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {viewerLocation ? "Around you" : "All plans"}
          </Text>
          <Text style={styles.sectionMeta}>
            {plans.length} {plans.length === 1 ? "plan" : "plans"}
          </Text>
        </View>

        {error !== "" && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => load(category)}
              activeOpacity={0.8}
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#171717" />
            <Text style={styles.loadingText}>Finding plans...</Text>
          </View>
        ) : (
          plans.map((plan) => (
            <TouchableOpacity
              key={plan.id}
              activeOpacity={0.9}
              style={styles.planCard}
              onPress={() => openPlan(plan)}
            >
              <View style={styles.planVisual}>
                <Text style={styles.planVisualText}>
                  {`${emojiForActivity(plan.activity_type)}  ${plan.activity_type.toUpperCase()}`}
                </Text>
              </View>

              <View style={styles.planBody}>
                <View style={styles.planTopRow}>
                  <Text style={styles.planType}>
                    {plan.activity_type.toUpperCase()}
                  </Text>
                  <Text style={styles.planPeople}>
                    {plan.member_count} / {plan.max_members} joined
                  </Text>
                </View>

                <Text style={styles.planTitle}>{plan.title}</Text>

                <Text style={styles.planMeta} numberOfLines={1}>
                  📍 {plan.location_name || "Location to be decided"}
                </Text>

                <View style={styles.planFooter}>
                  <Text style={styles.planTime}>
                    {plan.start_time
                      ? formatDate(plan.start_time)
                      : "Planning stage"}
                  </Text>

                  {typeof plan.distance_km === "number" && (
                    <Text style={styles.planDistance}>
                      {plan.distance_km.toFixed(1)} km away
                    </Text>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}

        {!loading && plans.length === 0 && error === "" && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Nothing matches that search</Text>
            <Text style={styles.emptyText}>
              Try another activity or clear the search.
            </Text>
          </View>
        )}

        <View style={styles.footerCard}>
          <Text style={styles.footerEyebrow}>A BETTER WAY TO MAKE PLANS</Text>
          <Text style={styles.footerTitle}>Less scrolling. More going out.</Text>
          <Text style={styles.footerText}>
            Browse plans, choose what feels right, and meet people who are
            already up for it.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7F6F3" },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 22,
  },
  eyebrow: {
    color: "#77736D",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.8,
  },
  title: {
    color: "#171717",
    fontSize: 31,
    fontWeight: "900",
    letterSpacing: -0.8,
    marginTop: 3,
  },
  subtitle: { color: "#77736D", fontSize: 12, marginTop: 5 },
  headerMark: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },
  headerMarkText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  searchBox: {
    height: 50,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DEDAD4",
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    marginBottom: 14,
  },
  searchIcon: { color: "#57534E", fontSize: 22, width: 28 },
  searchInput: { flex: 1, color: "#171717", fontSize: 13 },
  searchClear: { color: "#9A968F", fontSize: 14, paddingHorizontal: 4 },
  chips: { gap: 8, paddingBottom: 6 },
  chip: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#DCD8D2",
    backgroundColor: "#FFFFFF",
  },
  chipActive: { backgroundColor: "#171717", borderColor: "#171717" },
  chipText: { color: "#67635E", fontSize: 11, fontWeight: "700" },
  chipTextActive: { color: "#FFFFFF" },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 23,
    marginBottom: 12,
  },
  sectionTitle: { color: "#171717", fontSize: 18, fontWeight: "800" },
  sectionMeta: { color: "#89857F", fontSize: 10, fontWeight: "700" },
  planCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    overflow: "hidden",
    marginBottom: 14,
  },
  planVisual: {
    height: 96,
    backgroundColor: "#EEECE8",
    alignItems: "center",
    justifyContent: "center",
  },
  planVisualText: {
    color: "#4A4844",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 2.1,
  },
  planBody: { padding: 15 },
  planTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  planType: { color: "#B34E5A", fontSize: 9, fontWeight: "900", letterSpacing: 1.2 },
  planPeople: { color: "#77736D", fontSize: 9, fontWeight: "700" },
  planTitle: { color: "#171717", fontSize: 19, fontWeight: "800", marginTop: 6 },
  planMeta: { color: "#67635E", fontSize: 12, marginTop: 7 },
  planFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 7,
  },
  planTime: { color: "#77736D", fontSize: 11 },
  planDistance: { color: "#B34E5A", fontSize: 11, fontWeight: "800" },
  loadingBox: { paddingVertical: 50, alignItems: "center" },
  loadingText: { color: "#77736D", fontSize: 12, marginTop: 10 },
  empty: { paddingVertical: 50, alignItems: "center" },
  emptyTitle: { color: "#171717", fontSize: 17, fontWeight: "800" },
  emptyText: { color: "#77736D", fontSize: 12, marginTop: 6 },
  errorBox: {
    marginTop: 4,
    marginBottom: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8D5CF",
  },
  errorText: { color: "#686560", fontSize: 13, textAlign: "center" },
  retryButton: {
    alignSelf: "center",
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "#171717",
  },
  retryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  footerCard: {
    backgroundColor: "#171717",
    borderRadius: 20,
    padding: 20,
    marginTop: 8,
  },
  footerEyebrow: { color: "#BDB8B0", fontSize: 8, fontWeight: "900", letterSpacing: 1.5 },
  footerTitle: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "800",
    marginTop: 7,
  },
  footerText: { color: "#BDB8B0", fontSize: 12, lineHeight: 18, marginTop: 7 },
});
