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

import { apiFetch, getToken } from "@/lib/api";
import type { Community } from "@/lib/hangout-types";

export default function CommunitiesScreen() {
  const router = useRouter();

  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setError("");

    try {
      const token = await getToken();

      const data = await apiFetch<Community[]>("/communities", {
        auth: token !== null,
        token,
      });

      setCommunities(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not connect to the server."
      );
    }
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      await load();

      if (active) {
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);

    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      return communities;
    }

    return communities.filter((community) =>
      `${community.name} ${community.city ?? ""} ${
        community.description ?? ""
      }`
        .toLowerCase()
        .includes(q)
    );
  }, [communities, query]);

  function openCommunity(community: Community) {
    router.push({
      pathname: "/community/[id]",
      params: { id: String(community.id) },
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
            <Text style={styles.eyebrow}>YOUR PEOPLE</Text>
            <Text style={styles.title}>Communities</Text>
            <Text style={styles.subtitle}>
              Join groups, follow updates, RSVP to events.
            </Text>
          </View>

          <TouchableOpacity
            style={styles.newButton}
            onPress={() => router.push("/community/new")}
            activeOpacity={0.85}
          >
            <Text style={styles.newButtonText}>＋</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search communities"
            placeholderTextColor="#9A968F"
            style={styles.searchInput}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
              <Text style={styles.searchClear}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        {error !== "" && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={load}
              activeOpacity={0.8}
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#171717" />
            <Text style={styles.loadingText}>Loading communities...</Text>
          </View>
        ) : (
          visible.map((community) => (
            <TouchableOpacity
              key={community.id}
              activeOpacity={0.9}
              style={styles.card}
              onPress={() => openCommunity(community)}
            >
              <View style={styles.cardTop}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {community.name.charAt(0).toUpperCase()}
                  </Text>
                </View>

                <View style={styles.cardHeading}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {community.name}
                  </Text>

                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {community.member_count}{" "}
                    {community.member_count === 1 ? "member" : "members"}
                    {community.city ? ` · ${community.city}` : ""}
                  </Text>
                </View>

                {community.is_admin ? (
                  <View style={styles.badgeAdmin}>
                    <Text style={styles.badgeAdminText}>ADMIN</Text>
                  </View>
                ) : community.is_member ? (
                  <View style={styles.badgeMember}>
                    <Text style={styles.badgeMemberText}>JOINED</Text>
                  </View>
                ) : null}
              </View>

              {community.description ? (
                <Text style={styles.cardDescription} numberOfLines={2}>
                  {community.description}
                </Text>
              ) : null}
            </TouchableOpacity>
          ))
        )}

        {!loading && visible.length === 0 && error === "" && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {query ? "No communities match" : "No communities yet"}
            </Text>
            <Text style={styles.emptyText}>
              {query
                ? "Try a different search."
                : "Start one and invite people who'd love it."}
            </Text>

            {!query && (
              <TouchableOpacity
                style={styles.emptyButton}
                onPress={() => router.push("/community/new")}
                activeOpacity={0.85}
              >
                <Text style={styles.emptyButtonText}>Start a community</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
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
  eyebrow: { color: "#77736D", fontSize: 9, fontWeight: "900", letterSpacing: 1.8 },
  title: {
    color: "#171717",
    fontSize: 28,
    fontWeight: "900",
    marginTop: 4,
    letterSpacing: -0.7,
  },
  subtitle: { color: "#77736D", fontSize: 11, marginTop: 5 },
  newButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },
  newButtonText: { color: "#FFFFFF", fontSize: 22, fontWeight: "800", lineHeight: 24 },
  searchBox: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E0DDD7",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    marginBottom: 16,
  },
  searchIcon: { color: "#57534E", fontSize: 22, width: 28 },
  searchInput: { flex: 1, color: "#171717", fontSize: 13 },
  searchClear: { color: "#9A968F", fontSize: 14, paddingHorizontal: 4 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 15,
    marginBottom: 12,
  },
  cardTop: { flexDirection: "row", alignItems: "center" },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  cardHeading: { flex: 1 },
  cardTitle: { color: "#171717", fontSize: 16, fontWeight: "800" },
  cardMeta: { color: "#89857F", fontSize: 11, marginTop: 3, fontWeight: "600" },
  badgeAdmin: {
    backgroundColor: "#171717",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginLeft: 8,
  },
  badgeAdminText: { color: "#FFFFFF", fontSize: 8, fontWeight: "900", letterSpacing: 0.8 },
  badgeMember: {
    backgroundColor: "#EEECE8",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginLeft: 8,
  },
  badgeMemberText: { color: "#57534E", fontSize: 8, fontWeight: "900", letterSpacing: 0.8 },
  cardDescription: { color: "#67635E", fontSize: 12, lineHeight: 18, marginTop: 11 },
  loadingBox: { paddingVertical: 50, alignItems: "center" },
  loadingText: { color: "#77736D", fontSize: 12, marginTop: 10 },
  empty: { paddingVertical: 50, alignItems: "center" },
  emptyTitle: { color: "#171717", fontSize: 17, fontWeight: "800" },
  emptyText: { color: "#77736D", fontSize: 12, marginTop: 6, textAlign: "center" },
  emptyButton: {
    marginTop: 16,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "#171717",
  },
  emptyButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  errorBox: {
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
});
