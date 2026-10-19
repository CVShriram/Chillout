import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ApiError, apiFetch, clearToken, getToken } from "@/lib/api";

type Activity = {
  id: number;
  creator_id: number;
  title: string;
  description: string | null;
  activity_type: string;
  location_name: string | null;
  start_time: string | null;
  max_members: number;
  location_finalized: boolean;
  member_count: number;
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

  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ActivityDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [activity, setActivity] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [interestLoading, setInterestLoading] = useState(false);

  useEffect(() => {
    if (id) {
      fetchActivity();
    }
  }, [id]);

  async function fetchActivity() {
    try {
      setLoading(true);
      setError("");

      const data = await apiFetch<Activity>(`/activities/${id}`, {
        auth: false,
      });

      setActivity(data);
    } catch (err) {
      console.log("ACTIVITY DETAILS ERROR:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Could not load this hangout."
      );
    } finally {
      setLoading(false);
    }
  }

  async function expressInterest() {
    if (!activity) return;

    try {
      setInterestLoading(true);

      const token = await getToken();

      if (!token) {
        Alert.alert(
          "Sign in required",
          "Please sign in from the Home tab to join a hangout."
        );
        return;
      }

      await apiFetch(`/activities/${activity.id}/interest`, {
        method: "POST",
        token,
      });

      Alert.alert(
        "Request sent! 🎉",
        "Your request has been sent to the hangout creator."
      );
    } catch (err) {
      console.log("INTEREST ERROR:", err);

      if (err instanceof ApiError && err.status === 401) {
        await clearToken();
        Alert.alert("Session expired", "Please sign in again.");
        return;
      }

      Alert.alert(
        "Couldn't join",
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setInterestLoading(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color="#E8B84A"
          />
          <Text style={styles.loadingText}>
            Loading hangout...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !activity) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.errorEmoji}>😕</Text>

          <Text style={styles.errorTitle}>
            Hangout not found
          </Text>

          <Text style={styles.errorText}>
            {error || "This activity doesn't exist."}
          </Text>

          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>
              Go Back
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const full =
    activity.member_count >= activity.max_members;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* HEADER */}

        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backCircle}
            onPress={() => router.back()}
          >
            <Text style={styles.backArrow}>‹</Text>
          </TouchableOpacity>

          <Text style={styles.headerTitle}>
            HANGOUT
          </Text>

          <View style={styles.headerSpacer} />
        </View>

        {/* HERO */}

        <View style={styles.hero}>
          <Text style={styles.heroEmoji}>
            {emojiForActivity(activity.activity_type)}
          </Text>

          <View style={styles.typeBadge}>
            <Text style={styles.typeBadgeText}>
              {activity.activity_type}
            </Text>
          </View>
        </View>

        {/* TITLE */}

        <View style={styles.mainContent}>
          <Text style={styles.title}>
            {activity.title}
          </Text>

          <Text style={styles.description}>
            {activity.description ||
              "Come join this hangout and meet some new people!"}
          </Text>

          {/* INFO */}

          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <View style={styles.infoIconBox}>
                <Text style={styles.infoIcon}>📍</Text>
              </View>

              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>
                  LOCATION
                </Text>

                <Text style={styles.infoValue}>
                  {activity.location_name ||
                    "Location not finalized"}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <View style={styles.infoIconBox}>
                <Text style={styles.infoIcon}>🕐</Text>
              </View>

              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>
                  WHEN
                </Text>

                <Text style={styles.infoValue}>
                  {formatDate(activity.start_time)}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <View style={styles.infoIconBox}>
                <Text style={styles.infoIcon}>👥</Text>
              </View>

              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>
                  PEOPLE
                </Text>

                <Text style={styles.infoValue}>
                  {activity.member_count} /{" "}
                  {activity.max_members} members
                </Text>
              </View>
            </View>
          </View>

          {/* CREATOR */}

          <View style={styles.creatorSection}>
            <Text style={styles.sectionLabel}>
              HOSTED BY
            </Text>

            <View style={styles.creatorCard}>
              <View style={styles.creatorAvatar}>
                <Text style={styles.creatorAvatarText}>
                  👤
                </Text>
              </View>

              <View>
                <Text style={styles.creatorName}>
                  Hangout Creator
                </Text>

                <Text style={styles.creatorSubtext}>
                  Activity host
                </Text>
              </View>
            </View>
          </View>

          {/* JOIN */}

          <TouchableOpacity
            style={[
              styles.joinButton,
              full ? styles.disabledButton : null,
            ]}
            onPress={expressInterest}
            disabled={full || interestLoading}
          >
            {interestLoading ? (
              <ActivityIndicator color="#2B1810" />
            ) : (
              <>
                <Text style={styles.joinButtonText}>
                  {full
                    ? "HANGOUT IS FULL"
                    : "INTERESTED IN JOINING"}
                </Text>

                {!full && (
                  <Text style={styles.joinArrow}>
                    →
                  </Text>
                )}
              </>
            )}
          </TouchableOpacity>

          <Text style={styles.pendingText}>
            The host will approve your request before
            you become a member.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#2B1810",
  },

  scrollContent: {
    paddingBottom: 35,
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 30,
  },

  loadingText: {
    color: "#F5EBDD",
    marginTop: 15,
    fontSize: 16,
  },

  errorEmoji: {
    fontSize: 55,
    marginBottom: 15,
  },

  errorTitle: {
    color: "#F8EBDD",
    fontSize: 24,
    fontWeight: "800",
  },

  errorText: {
    color: "#C9AFA0",
    fontSize: 14,
    textAlign: "center",
    marginTop: 8,
  },

  header: {
    height: 65,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },

  backCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#513020",
    borderWidth: 1,
    borderColor: "#6D4834",
    alignItems: "center",
    justifyContent: "center",
  },

  backArrow: {
    color: "#E8B84A",
    fontSize: 34,
    lineHeight: 36,
    marginTop: -3,
  },

  headerTitle: {
    color: "#E8B84A",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 3,
  },

  headerSpacer: {
    width: 42,
  },

  hero: {
    height: 230,
    marginHorizontal: 18,
    borderRadius: 28,
    backgroundColor: "#513020",
    borderWidth: 1,
    borderColor: "#6D4834",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  heroEmoji: {
    fontSize: 100,
  },

  typeBadge: {
    position: "absolute",
    bottom: 18,
    backgroundColor: "#E8B84A",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },

  typeBadgeText: {
    color: "#2B1810",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  mainContent: {
    paddingHorizontal: 20,
    paddingTop: 25,
  },

  title: {
    color: "#F8EBDD",
    fontSize: 32,
    fontWeight: "900",
    lineHeight: 38,
  },

  description: {
    color: "#D8C4B7",
    fontSize: 15,
    lineHeight: 23,
    marginTop: 12,
  },

  infoCard: {
    marginTop: 25,
    backgroundColor: "#3B2419",
    borderRadius: 22,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 17,
  },

  infoIconBox: {
    width: 45,
    height: 45,
    borderRadius: 14,
    backgroundColor: "#513020",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },

  infoIcon: {
    fontSize: 20,
  },

  infoContent: {
    flex: 1,
  },

  infoLabel: {
    color: "#A88F80",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
  },

  infoValue: {
    color: "#F5EBDD",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 3,
  },

  divider: {
    height: 1,
    backgroundColor: "#5A3929",
  },

  creatorSection: {
    marginTop: 25,
  },

  sectionLabel: {
    color: "#A88F80",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 10,
  },

  creatorCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#3B2419",
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  creatorAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#513020",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },

  creatorAvatarText: {
    fontSize: 23,
  },

  creatorName: {
    color: "#F8EBDD",
    fontSize: 15,
    fontWeight: "800",
  },

  creatorSubtext: {
    color: "#A88F80",
    fontSize: 12,
    marginTop: 2,
  },

  joinButton: {
    marginTop: 28,
    height: 58,
    borderRadius: 19,
    backgroundColor: "#E8B84A",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },

  disabledButton: {
    backgroundColor: "#6D4834",
  },

  joinButtonText: {
    color: "#2B1810",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 0.5,
  },

  joinArrow: {
    color: "#2B1810",
    fontSize: 23,
    fontWeight: "900",
    marginLeft: 12,
  },

  pendingText: {
    color: "#8F7668",
    fontSize: 11,
    textAlign: "center",
    lineHeight: 17,
    marginTop: 10,
    paddingHorizontal: 20,
  },

  backButton: {
    marginTop: 25,
    paddingHorizontal: 25,
    paddingVertical: 13,
    borderRadius: 15,
    backgroundColor: "#E8B84A",
  },

  backButtonText: {
    color: "#2B1810",
    fontWeight: "900",
  },
});