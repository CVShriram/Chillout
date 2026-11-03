import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { ApiError, apiFetch, getToken } from "@/lib/api";
import { parseServerDate } from "@/lib/date";

type BaseActivity = {
  id: number;
  title: string;
  activity_type: string;
  start_time: string | null;
  max_members: number;
  member_count: number;
  location_name?: string | null;
};

type CreatedActivity = BaseActivity & {
  description: string | null;
  pending_count: number;
};

type JoinedActivity = BaseActivity & {
  creator_id: number;
};

type PendingRequest = {
  activity_id: number;
  activity_title: string;
  activity_type: string;
  start_time: string | null;
  status: string;
};

type PastActivity = BaseActivity & {
  creator_id: number;
  role: "creator" | "member";
};

type IncomingRequest = {
  activity_id: number;
  user_id: number;
  user_name: string;
  activity_title: string;
  activity_type: string;
  start_time: string | null;
  created_at: string | null;
};

type MyHangouts = {
  created: CreatedActivity[];
  joined: JoinedActivity[];
  incoming_requests: IncomingRequest[];
  pending_requests: PendingRequest[];
  past: PastActivity[];
};

const EMPTY: MyHangouts = {
  created: [],
  joined: [],
  incoming_requests: [],
  pending_requests: [],
  past: [],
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
    return "Time not specified";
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

export default function MyHangoutsScreen() {
  const router = useRouter();

  const [data, setData] = useState<MyHangouts>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [actingOn, setActingOn] = useState<string | null>(null);

  const load = useCallback(async (isRefresh: boolean) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const token = await getToken();

      if (!token) {
        setSignedOut(true);
        setData(EMPTY);
        return;
      }

      setSignedOut(false);

      const result = await apiFetch<MyHangouts>("/activities/me", {
        token,
      });

      setData({
        created: result.created ?? [],
        joined: result.joined ?? [],
        incoming_requests: result.incoming_requests ?? [],
        pending_requests: result.pending_requests ?? [],
        past: result.past ?? [],
      });
      setHasLoadedOnce(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSignedOut(true);
        setData(EMPTY);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load your hangouts."
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load])
  );

  const openActivity = (id: number) => {
    router.push({
      pathname: "/activity/[id]",
      params: { id: String(id) },
    });
  };

  const moderate = async (
    request: IncomingRequest,
    action: "accept" | "reject"
  ) => {
    const key = `${request.activity_id}-${request.user_id}`;
    setActingOn(key);

    try {
      const token = await getToken();

      if (!token) {
        setSignedOut(true);
        return;
      }

      await apiFetch(
        `/activities/${request.activity_id}/interests/${request.user_id}/${action}`,
        { method: "POST", token }
      );

      await load(true);
    } catch (err) {
      Alert.alert(
        action === "accept"
          ? "Could not accept request"
          : "Could not decline request",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setActingOn(null);
    }
  };

  const totalHangouts =
    data.created.length +
    data.joined.length +
    data.incoming_requests.length +
    data.pending_requests.length +
    data.past.length;

  if (loading && !hasLoadedOnce) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#171717" />
          <Text style={styles.loadingText}>Loading your hangouts...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor="#171717"
            colors={["#171717"]}
          />
        }
      >
        {/* HEADER */}
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>YOUR PLANS</Text>
            <Text style={styles.title}>My Hangouts</Text>
            <Text style={styles.subtitle}>
              Everything you're hosting, joining, or waiting on.
            </Text>
          </View>

          <View style={styles.headerMark}>
            <Text style={styles.headerMarkText}>H</Text>
          </View>
        </View>

        {/* SIGNED OUT */}
        {signedOut && (
          <View style={styles.stateCard}>
            <Text style={styles.stateEmoji}>🔒</Text>
            <Text style={styles.stateTitle}>You're signed out</Text>
            <Text style={styles.stateText}>
              Sign in from the Home tab to see and manage your hangouts.
            </Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => router.replace("/")}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>Go to Home</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ERROR */}
        {!signedOut && error !== "" && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Something went wrong</Text>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => load(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.retryButtonText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* EMPTY */}
        {!signedOut && error === "" && totalHangouts === 0 && (
          <View style={styles.stateCard}>
            <Text style={styles.stateEmoji}>🗓️</Text>
            <Text style={styles.stateTitle}>No hangouts yet</Text>
            <Text style={styles.stateText}>
              Create a hangout or send an interest request and it will show up
              here.
            </Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => router.push("/create")}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>Create a Hangout</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CREATED BY ME */}
        {!signedOut && data.created.length > 0 && (
          <Section title="Created by Me" count={data.created.length}>
            {data.created.map((item) => (
              <Card
                key={`created-${item.id}`}
                emoji={emojiForActivity(item.activity_type)}
                type={item.activity_type}
                title={item.title}
                location={item.location_name}
                time={formatDate(item.start_time)}
                meta={`${item.member_count}/${item.max_members} members`}
                badge={
                  item.pending_count > 0
                    ? `${item.pending_count} request${
                        item.pending_count > 1 ? "s" : ""
                      }`
                    : undefined
                }
                onPress={() => openActivity(item.id)}
              />
            ))}
          </Section>
        )}

        {/* JOINED HANGOUTS */}
        {!signedOut && data.joined.length > 0 && (
          <Section title="Joined Hangouts" count={data.joined.length}>
            {data.joined.map((item) => (
              <Card
                key={`joined-${item.id}`}
                emoji={emojiForActivity(item.activity_type)}
                type={item.activity_type}
                title={item.title}
                location={item.location_name}
                time={formatDate(item.start_time)}
                meta={`${item.member_count}/${item.max_members} members`}
                badge="Joined"
                badgeTone="positive"
                onPress={() => openActivity(item.id)}
              />
            ))}
          </Section>
        )}

        {/* REQUESTS TO REVIEW */}
        {!signedOut && data.incoming_requests.length > 0 && (
          <Section title="Requests to Review" count={data.incoming_requests.length}>
            {data.incoming_requests.map((item) => {
              const key = `${item.activity_id}-${item.user_id}`;
              const busy = actingOn === key;

              return (
                <RequestCard
                  key={key}
                  emoji={emojiForActivity(item.activity_type)}
                  title={item.activity_title}
                  requester={item.user_name}
                  time={formatDate(item.start_time)}
                  busy={busy}
                  onAccept={() => moderate(item, "accept")}
                  onReject={() => moderate(item, "reject")}
                  onView={() => openActivity(item.activity_id)}
                />
              );
            })}
          </Section>
        )}

        {/* PENDING REQUESTS */}
        {!signedOut && data.pending_requests.length > 0 && (
          <Section
            title="Pending Requests"
            count={data.pending_requests.length}
          >
            {data.pending_requests.map((item) => (
              <Card
                key={`pending-${item.activity_id}`}
                emoji={emojiForActivity(item.activity_type)}
                type={item.activity_type}
                title={item.activity_title}
                time={formatDate(item.start_time)}
                badge="Awaiting approval"
                onPress={() => openActivity(item.activity_id)}
              />
            ))}
          </Section>
        )}

        {/* PAST HANGOUTS */}
        {!signedOut && data.past.length > 0 && (
          <Section title="Past Hangouts" count={data.past.length}>
            {data.past.map((item) => (
              <Card
                key={`past-${item.id}`}
                emoji={emojiForActivity(item.activity_type)}
                type={item.activity_type}
                title={item.title}
                location={item.location_name}
                time={formatDate(item.start_time)}
                meta={`${item.member_count}/${item.max_members} members`}
                badge={item.role === "creator" ? "You hosted" : "You joined"}
                muted
                onPress={() => openActivity(item.id)}
              />
            ))}
          </Section>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionCount}>{count}</Text>
      </View>
      {children}
    </View>
  );
}

function Card({
  emoji,
  type,
  title,
  location,
  time,
  meta,
  badge,
  badgeTone,
  muted,
  onPress,
}: {
  emoji: string;
  type: string;
  title: string;
  location?: string | null;
  time: string;
  meta?: string;
  badge?: string;
  badgeTone?: "positive";
  muted?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, muted && styles.cardMuted]}
      onPress={onPress}
      activeOpacity={0.9}
    >
      <View style={styles.cardVisual}>
        <Text style={styles.cardEmoji}>{emoji}</Text>
      </View>

      <View style={styles.cardBody}>
        <View style={styles.cardTopRow}>
          <Text style={styles.cardType}>{type.toUpperCase()}</Text>
          {badge ? (
            <View
              style={[
                styles.badge,
                badgeTone === "positive" && styles.badgePositive,
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  badgeTone === "positive" && styles.badgeTextPositive,
                ]}
              >
                {badge}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.cardTitle} numberOfLines={2}>
          {title}
        </Text>

        {location ? (
          <Text style={styles.cardMeta} numberOfLines={1}>
            📍 {location}
          </Text>
        ) : null}

        <Text style={styles.cardMeta} numberOfLines={1}>
          🕐 {time}
        </Text>

        {meta ? <Text style={styles.cardMetaSubtle}>{meta}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

function RequestCard({
  emoji,
  title,
  requester,
  time,
  busy,
  onAccept,
  onReject,
  onView,
}: {
  emoji: string;
  title: string;
  requester: string;
  time: string;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
  onView: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.requestCard}
      onPress={onView}
      activeOpacity={0.9}
    >
      <View style={styles.cardVisual}>
        <Text style={styles.cardEmoji}>{emoji}</Text>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.cardType}>REQUEST</Text>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.cardMeta} numberOfLines={1}>
          👤 {requester} wants to join
        </Text>
        <Text style={styles.cardMeta} numberOfLines={1}>
          🕐 {time}
        </Text>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.outlineButton, busy && styles.buttonDisabled]}
            onPress={(e) => {
              e.stopPropagation();
              onReject();
            }}
            activeOpacity={0.85}
            disabled={busy}
          >
            <Text style={[styles.outlineButtonText, busy && styles.buttonTextDisabled]}>
              Decline
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.ghostButton, busy && styles.buttonDisabled]}
            onPress={(e) => {
              e.stopPropagation();
              onAccept();
            }}
            activeOpacity={0.85}
            disabled={busy}
          >
            <Text style={[styles.ghostButtonText, busy && styles.buttonTextDisabled]}>
              Accept
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F7F6F3",
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    color: "#171717",
    marginTop: 15,
    fontSize: 16,
  },

  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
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

  subtitle: {
    color: "#77736D",
    fontSize: 12,
    marginTop: 5,
    maxWidth: 260,
  },

  headerMark: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },

  headerMarkText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900",
  },

  section: {
    marginBottom: 22,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 11,
  },

  sectionTitle: {
    color: "#171717",
    fontSize: 17,
    fontWeight: "800",
  },

  sectionCount: {
    color: "#89857F",
    fontSize: 11,
    fontWeight: "800",
    backgroundColor: "#EEECE8",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 3,
    overflow: "hidden",
  },

  card: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    marginBottom: 11,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },

  cardMuted: {
    opacity: 0.72,
  },

  cardVisual: {
    width: 74,
    backgroundColor: "#F0EFEC",
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: "#E6E3DD",
  },

  cardEmoji: {
    fontSize: 30,
  },

  cardBody: {
    flex: 1,
    padding: 13,
  },

  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 5,
  },

  cardType: {
    color: "#B34E5A",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
  },

  badge: {
    backgroundColor: "#F5E7E8",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  badgePositive: {
    backgroundColor: "#E5EFE6",
  },

  badgeText: {
    color: "#B34E5A",
    fontSize: 9,
    fontWeight: "800",
  },

  badgeTextPositive: {
    color: "#3E7A4A",
  },

  cardTitle: {
    color: "#171717",
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 6,
  },

  cardMeta: {
    color: "#67635E",
    fontSize: 12,
    marginTop: 2,
  },

  cardMetaSubtle: {
    color: "#8B8781",
    fontSize: 11,
    marginTop: 6,
    fontWeight: "700",
  },

  requestCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    marginBottom: 11,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },

  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },

  outlineButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#171717",
    borderRadius: 14,
    paddingVertical: 9,
    alignItems: "center",
  },

  outlineButtonText: {
    color: "#171717",
    fontSize: 12,
    fontWeight: "800",
  },

  ghostButton: {
    flex: 1,
    backgroundColor: "#171717",
    borderRadius: 14,
    paddingVertical: 9,
    alignItems: "center",
  },

  ghostButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  buttonDisabled: {
    opacity: 0.4,
  },

  buttonTextDisabled: {
    opacity: 0.9,
  },

  stateCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 30,
    alignItems: "center",
    marginTop: 10,
  },

  stateEmoji: {
    fontSize: 42,
    marginBottom: 12,
  },

  stateTitle: {
    color: "#171717",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },

  stateText: {
    color: "#77736D",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },

  primaryButton: {
    marginTop: 20,
    backgroundColor: "#171717",
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 16,
  },

  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  errorBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 20,
    alignItems: "center",
  },

  errorTitle: {
    color: "#171717",
    fontSize: 16,
    fontWeight: "800",
  },

  errorText: {
    color: "#77736D",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
    marginTop: 6,
  },

  retryButton: {
    marginTop: 15,
    backgroundColor: "#171717",
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 15,
  },

  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
});
