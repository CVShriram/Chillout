import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

const { width } = Dimensions.get("window");

const BASE_API_URL =
  "http://172.20.10.2:8000/activities/nearby?latitude=13.0827&longitude=80.2707&radius_km=10";

const SWIPE_THRESHOLD = width * 0.25;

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
  distance_km: number;
};

const ACTIVITY_TYPES = [
  { name: "Coffee", emoji: "☕" },
  { name: "Football", emoji: "⚽" },
  { name: "Cricket", emoji: "🏏" },
  { name: "Beach", emoji: "🏖️" },
  { name: "Shopping", emoji: "🛍️" },
  { name: "Gaming", emoji: "🎮" },
  { name: "Movies", emoji: "🎬" },
  { name: "Sports", emoji: "🏃" },
];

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
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function HomeScreen() {
  const router = useRouter();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);

  const [showFilters, setShowFilters] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);

  // Authentication
  const [authReady, setAuthReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  const position = useRef(new Animated.ValueXY()).current;

  useEffect(() => {
    loadSavedToken();
    fetchActivities([]);
  }, []);

  async function loadSavedToken() {
    try {
      const savedToken = await AsyncStorage.getItem("hangout_access_token");
      setToken(savedToken);
    } catch (err) {
      console.log("TOKEN LOAD ERROR:", err);
    } finally {
      setAuthReady(true);
    }
  }

  async function submitAuth() {
    const email = authEmail.trim();

    if (!email || !authPassword) {
      setAuthError("Please enter your email and password.");
      return;
    }

    if (authMode === "register" && !authName.trim()) {
      setAuthError("Please enter your name.");
      return;
    }

    try {
      setAuthLoading(true);
      setAuthError("");

      if (authMode === "register") {
        const registerResponse = await fetch(
          "http://172.20.10.2:8000/auth/register",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              name: authName.trim(),
              email,
              password: authPassword,
            }),
          }
        );

        const registerData = await registerResponse.json();

        if (!registerResponse.ok) {
          throw new Error(
            registerData.detail || "Registration failed."
          );
        }
      }

      const loginResponse = await fetch(
        "http://172.20.10.2:8000/auth/login",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email,
            password: authPassword,
          }),
        }
      );

      const loginData = await loginResponse.json();

      if (!loginResponse.ok) {
        throw new Error(
          loginData.detail || "Login failed."
        );
      }

      await AsyncStorage.setItem(
        "hangout_access_token",
        loginData.access_token
      );

      setToken(loginData.access_token);
      setAuthPassword("");
      setAuthError("");

      Alert.alert(
        authMode === "register" ? "Welcome to Hangout!" : "Welcome back!",
        "You're now signed in."
      );
    } catch (err) {
      console.log("AUTH ERROR:", err);
      setAuthError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function expressInterest() {
    if (!currentActivity) {
      return;
    }

    if (!token) {
      setAuthError("Please sign in to express interest.");
      return;
    }

    try {
      const response = await fetch(
        `http://172.20.10.2:8000/activities/${currentActivity.id}/interest`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401) {
          await AsyncStorage.removeItem("hangout_access_token");
          setToken(null);
          setAuthError("Your session expired. Please sign in again.");
          return;
        }

        throw new Error(
          data.detail || "Could not express interest."
        );
      }

      console.log("INTEREST SUCCESS:", data);
      swipeCard("right");
    } catch (err) {
      console.log("INTEREST ERROR:", err);
      Alert.alert(
        "Could not send interest",
        err instanceof Error
          ? err.message
          : "Please try again."
      );
    }
  }

  async function fetchActivities(types: string[]) {
    try {
      setLoading(true);
      setError("");

      let url = BASE_API_URL;

      if (types.length > 0) {
        url =
          BASE_API_URL +
          "&activity_type=" +
          encodeURIComponent(types.join(","));
      }

      console.log("FETCHING:", url);

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error("Failed to fetch activities");
      }

      const data: Activity[] = await response.json();

      setActivities(data);
      setCurrentIndex(0);
    } catch (err) {
      console.log("API ERROR:", err);

      setError(
        "Could not connect to the server. Make sure FastAPI is running."
      );
    } finally {
      setLoading(false);
    }
  }

  function toggleActivityType(type: string) {
    if (selectedTypes.includes(type)) {
      setSelectedTypes(
        selectedTypes.filter((item) => item !== type)
      );
    } else {
      setSelectedTypes([...selectedTypes, type]);
    }
  }

  function applyFilters() {
    setShowFilters(false);
    fetchActivities(selectedTypes);
  }

  function clearFilters() {
    setSelectedTypes([]);
    setShowFilters(false);
    fetchActivities([]);
  }

  function resetCardPosition() {
    Animated.spring(position, {
      toValue: {
        x: 0,
        y: 0,
      },
      useNativeDriver: true,
    }).start();
  }

  function swipeCard(direction: "left" | "right") {
    const destination =
      direction === "right"
        ? width * 1.5
        : -width * 1.5;

    Animated.timing(position, {
      toValue: {
        x: destination,
        y: 0,
      },
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      setCurrentIndex((index) => index + 1);

      position.setValue({
        x: 0,
        y: 0,
      });
    });
  }

  const panResponder = useRef(
    PanResponder.create({
      /*
       * IMPORTANT:
       * We don't capture the initial touch anymore.
       * This allows buttons inside the card to work.
       */
      onStartShouldSetPanResponder: () => false,

      /*
       * Only take control when the user actually moves
       * horizontally enough to start a swipe.
       */
      onMoveShouldSetPanResponder: (_, gesture) => {
        return Math.abs(gesture.dx) > 10;
      },

      onPanResponderMove: (_, gesture) => {
        position.setValue({
          x: gesture.dx,
          y: gesture.dy,
        });
      },

      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx > SWIPE_THRESHOLD) {
          expressInterest();
        } else if (gesture.dx < -SWIPE_THRESHOLD) {
          swipeCard("left");
        } else {
          resetCardPosition();
        }
      },
    })
  ).current;

  const currentActivity = activities[currentIndex];

  const rotate = position.x.interpolate({
    inputRange: [-width, 0, width],
    outputRange: ["-12deg", "0deg", "12deg"],
  });

  const interestedOpacity = position.x.interpolate({
    inputRange: [0, width * 0.2],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  const skipOpacity = position.x.interpolate({
    inputRange: [-width * 0.2, 0],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });

  if (!authReady || loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color="#171717"
          />

          <Text style={styles.loadingText}>
            Finding hangouts...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <View>
          <Text style={styles.logo}>
            HANGOUT
          </Text>

          <Text style={styles.subtitle}>
            Find your people.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.profileButton}
          activeOpacity={0.8}
        >
          <Text style={styles.profileText}>
            ●
          </Text>
        </TouchableOpacity>
      </View>

      {/* FILTER TABS */}
      <View style={styles.filters}>
        <TouchableOpacity
          style={[
            styles.filter,
            styles.activeFilter,
          ]}
          onPress={() => setShowFilters(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.activeFilterText}>
            For You
            {selectedTypes.length > 0
              ? " • " + selectedTypes.length
              : ""}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.filter}
          activeOpacity={0.8}
        >
          <Text style={styles.filterText}>
            Nearby
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.filter}
          activeOpacity={0.8}
        >
          <Text style={styles.filterText}>
            Popular
          </Text>
        </TouchableOpacity>
      </View>

      {/* FILTER PANEL */}
      {showFilters && (
        <View style={styles.filterPanel}>
          <View style={styles.filterHeader}>
            <View>
              <Text style={styles.filterTitle}>
                What are you into?
              </Text>

              <Text style={styles.filterSubtitle}>
                Choose one or more activities
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setShowFilters(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.closeText}>
                ✕
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.typeGrid}>
            {ACTIVITY_TYPES.map((activity) => {
              const selected =
                selectedTypes.includes(activity.name);

              return (
                <TouchableOpacity
                  key={activity.name}
                  style={[
                    styles.typeOption,
                    selected
                      ? styles.selectedTypeOption
                      : null,
                  ]}
                  onPress={() =>
                    toggleActivityType(activity.name)
                  }
                  activeOpacity={0.8}
                >
                  <View style={styles.typeInitial}>
                    <Text style={styles.typeInitialText}>
                      {activity.name.charAt(0)}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.typeOptionText,
                      selected
                        ? styles.selectedTypeOptionText
                        : null,
                    ]}
                  >
                    {activity.name}
                  </Text>

                  {selected && (
                    <View style={styles.checkCircle}>
                      <Text style={styles.checkText}>
                        ✓
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.filterActions}>
            <TouchableOpacity
              style={styles.clearButton}
              onPress={clearFilters}
              activeOpacity={0.8}
            >
              <Text style={styles.clearButtonText}>
                Clear
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.applyButton}
              onPress={applyFilters}
              activeOpacity={0.8}
            >
              <Text style={styles.applyButtonText}>
                Apply Filters
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ERROR */}
      {error !== "" && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>
            {error}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() =>
              fetchActivities(selectedTypes)
            }
            activeOpacity={0.8}
          >
            <Text style={styles.retryText}>
              Retry
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* CARD AREA */}
      <View style={styles.cardArea}>
        {/* NO ACTIVITIES */}
        {activities.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyMark}>
              <Text style={styles.emptyMarkText}>—</Text>
            </View>

            <Text style={styles.emptyTitle}>
              No hangouts nearby
            </Text>

            <Text style={styles.emptyText}>
              There aren't any activities matching
              your filters.
            </Text>

            <TouchableOpacity
              style={styles.refreshButton}
              onPress={clearFilters}
              activeOpacity={0.8}
            >
              <Text style={styles.refreshText}>
                Show All
              </Text>
            </TouchableOpacity>
          </View>
        ) : currentIndex >= activities.length ? (
          /* ALL CARDS FINISHED */
          <View style={styles.emptyCard}>
            <View style={styles.emptyMark}>
              <Text style={styles.emptyMarkText}>✓</Text>
            </View>

            <Text style={styles.emptyTitle}>
              You're all caught up!
            </Text>

            <Text style={styles.emptyText}>
              You've gone through all nearby
              hangouts.
            </Text>

            <TouchableOpacity
              style={styles.refreshButton}
              onPress={() =>
                fetchActivities(selectedTypes)
              }
              activeOpacity={0.8}
            >
              <Text style={styles.refreshText}>
                Find More
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* NEXT CARD */}
            {currentIndex + 1 < activities.length && (
              <View
                style={[
                  styles.card,
                  styles.nextCard,
                ]}
              >
                <View style={styles.imagePlaceholder}>
                  <Text style={styles.activityVisualLabel}>
                    {activities[currentIndex + 1].activity_type.toUpperCase()}
                  </Text>
                </View>

                <View style={styles.cardContent}>
                  <Text style={styles.cardTitle}>
                    {activities[currentIndex + 1].title}
                  </Text>
                </View>
              </View>
            )}

            {/* CURRENT CARD */}
            <Animated.View
              {...panResponder.panHandlers}
              style={[
                styles.card,
                {
                  transform: [
                    {
                      translateX: position.x,
                    },
                    {
                      translateY: position.y,
                    },
                    {
                      rotate: rotate,
                    },
                  ],
                },
              ]}
            >
              {/* INTERESTED SWIPE LABEL */}
              <Animated.View
                style={[
                  styles.swipeLabel,
                  styles.interestedLabel,
                  {
                    opacity: interestedOpacity,
                  },
                ]}
              >
                <Text style={styles.interestedText}>
                  INTERESTED
                </Text>
              </Animated.View>

              {/* SKIP SWIPE LABEL */}
              <Animated.View
                style={[
                  styles.swipeLabel,
                  styles.skipLabel,
                  {
                    opacity: skipOpacity,
                  },
                ]}
              >
                <Text style={styles.skipText}>
                  SKIP
                </Text>
              </Animated.View>

              {/* IMAGE / EMOJI */}
              <View style={styles.imagePlaceholder}>
                <Text style={styles.activityVisualLabel}>
                  {currentActivity.activity_type.toUpperCase()}
                </Text>
              </View>

              {/* CARD CONTENT */}
              <View style={styles.cardContent}>
                <View style={styles.titleRow}>
                  <Text style={styles.cardTitle}>
                    {currentActivity.title}
                  </Text>

                  <View style={styles.typeBadge}>
                    <Text style={styles.typeText}>
                      {currentActivity.activity_type}
                    </Text>
                  </View>
                </View>

                <Text style={styles.description}>
                  {currentActivity.description ||
                    "Come join this hangout!"}
                </Text>

                <View style={styles.infoRow}>
                  <Text style={styles.infoIcon}>
                    📍
                  </Text>

                  <Text style={styles.infoText}>
                    {currentActivity.location_name ||
                      "Location nearby"}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoIcon}>
                    🕐
                  </Text>

                  <Text style={styles.infoText}>
                    {formatDate(
                      currentActivity.start_time
                    )}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoIcon}>
                    👥
                  </Text>

                  <Text style={styles.infoText}>
                    {currentActivity.member_count} /{" "}
                    {currentActivity.max_members} members
                  </Text>
                </View>

                <View style={styles.distanceRow}>
                  <Text style={styles.distanceText}>
                    {currentActivity.distance_km.toFixed(
                      1
                    )}{" "}
                    km away
                  </Text>
                </View>

                {/* VIEW DETAILS BUTTON */}
                <TouchableOpacity
                  style={styles.detailsButton}
                  onPress={() =>
                  router.push({
                    pathname: "/activity/[id]",
                    params: {
                      id: String(currentActivity.id),
                    },
                  })
                }
                  activeOpacity={0.8}
                >
                  <Text style={styles.detailsButtonText}>
                    View Details →
                  </Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          </>
        )}
      </View>

      {/* SWIPE ACTION BUTTONS */}
      {currentIndex < activities.length && (
        <View style={styles.actions}>
          {/* SKIP */}
          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.skipButton,
            ]}
            onPress={() => swipeCard("left")}
            activeOpacity={0.8}
          >
            <Text style={styles.skipButtonText}>
              ✕
            </Text>
          </TouchableOpacity>

          {/* INTERESTED */}
          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.interestedButton,
            ]}
            onPress={expressInterest}
            activeOpacity={0.8}
          >
            <Text style={styles.interestedButtonText}>
              ♥
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* AUTH OVERLAY */}
      {!token && authReady && (
        <View style={styles.authOverlay}>
          <KeyboardAvoidingView
            style={styles.authKeyboard}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={styles.authCard}>
              <Text style={styles.authLogo}>HANGOUT</Text>

              <Text style={styles.authTitle}>
                {authMode === "login"
                  ? "Welcome back"
                  : "Join Hangout"}
              </Text>

              <Text style={styles.authSubtitle}>
                {authMode === "login"
                  ? "Sign in to join hangouts and meet people."
                  : "Create an account to start joining hangouts."}
              </Text>

              {authMode === "register" && (
                <TextInput
                  style={styles.authInput}
                  placeholder="Your name"
                  placeholderTextColor="#718198"
                  value={authName}
                  onChangeText={setAuthName}
                  autoCapitalize="words"
                />
              )}

              <TextInput
                style={styles.authInput}
                placeholder="Email"
                placeholderTextColor="#718198"
                value={authEmail}
                onChangeText={setAuthEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <TextInput
                style={styles.authInput}
                placeholder="Password"
                placeholderTextColor="#718198"
                value={authPassword}
                onChangeText={setAuthPassword}
                secureTextEntry
                autoCapitalize="none"
              />

              {authError !== "" && (
                <Text style={styles.authError}>
                  {authError}
                </Text>
              )}

              <TouchableOpacity
                style={styles.authButton}
                onPress={submitAuth}
                disabled={authLoading}
                activeOpacity={0.8}
              >
                {authLoading ? (
                  <ActivityIndicator color="#F7F6F3" />
                ) : (
                  <Text style={styles.authButtonText}>
                    {authMode === "login"
                      ? "Sign In"
                      : "Create Account"}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.authSwitch}
                onPress={() => {
                  setAuthMode(
                    authMode === "login"
                      ? "register"
                      : "login"
                  );
                  setAuthError("");
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.authSwitchText}>
                  {authMode === "login"
                    ? "New here? Create an account"
                    : "Already have an account? Sign in"}
                </Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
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

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 15,
  },

  logo: {
    color: "#171717",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 3,
  },

  subtitle: {
    color: "#6D6A66",
    fontSize: 13,
    marginTop: 2,
  },

  profileButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E3E0DB",
  },

  profileText: {
    color: "#171717",
    fontSize: 20,
  },

  filters: {
    flexDirection: "row",
    paddingHorizontal: 20,
    marginBottom: 12,
    gap: 8,
  },

  filter: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
  },

  activeFilter: {
    backgroundColor: "#E85D68",
    borderWidth: 1,
    borderColor: "#E85D68",
    shadowColor: "#000000",
    shadowOpacity: 0.04,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },

  filterText: {
    color: "#6D6A66",
    fontSize: 13,
    fontWeight: "600",
  },

  activeFilterText: {
    color: "#F7F6F3",
    fontSize: 13,
    fontWeight: "800",
  },

  filterPanel: {
    marginHorizontal: 18,
    marginBottom: 8,
    padding: 18,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
    zIndex: 20,
  },

  filterHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  filterTitle: {
    color: "#171717",
    fontSize: 20,
    fontWeight: "800",
  },

  filterSubtitle: {
    color: "#6D6A66",
    fontSize: 12,
    marginTop: 3,
  },

  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },

  closeText: {
    color: "#6D6A66",
    fontSize: 16,
    fontWeight: "700",
  },

  typeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
    marginTop: 15,
  },

  typeOption: {
    width: "48%",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
  },

  selectedTypeOption: {
    backgroundColor: "#171717",
    borderColor: "#171717",
  },

  typeInitial: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F0EFEC",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 9,
  },

  typeInitialText: {
    color: "#4B4945",
    fontSize: 11,
    fontWeight: "800",
  },

  typeOptionText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
    flex: 1,
  },

  selectedTypeOptionText: {
    color: "#F7F6F3",
  },

  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#F7F6F3",
    justifyContent: "center",
    alignItems: "center",
  },

  checkText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "900",
  },

  filterActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },

  clearButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 15,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
  },

  clearButtonText: {
    color: "#6D6A66",
    fontWeight: "800",
  },

  applyButton: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 15,
    alignItems: "center",
    backgroundColor: "#E85D68",
  },

  applyButtonText: {
    color: "#FFFFFF",
    fontWeight: "900",
  },

  cardArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },

  card: {
    position: "absolute",
    width: width - 36,
    height: "88%",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#D8D5CF",
    shadowColor: "#000000",
    shadowOpacity: 0.10,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },

  nextCard: {
    transform: [{ scale: 0.96 }],
    opacity: 0.6,
  },

  imagePlaceholder: {
    height: "43%",
    backgroundColor: "#F0EFEC",
    justifyContent: "center",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#E2DFD9",
  },

  activityVisualLabel: {
    color: "#4A4844",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 2.2,
  },

  cardContent: {
    flex: 1,
    padding: 20,
  },

  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  cardTitle: {
    flex: 1,
    color: "#171717",
    fontSize: 25,
    fontWeight: "800",
  },

  typeBadge: {
    backgroundColor: "#F5F4F1",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D6D2CC",
  },

  typeText: {
    color: "#171717",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },

  description: {
    color: "#686560",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
    marginBottom: 15,
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },

  infoIcon: {
    fontSize: 17,
    width: 28,
  },

  infoText: {
    color: "#4F4D49",
    fontSize: 14,
    flex: 1,
  },

  distanceRow: {
    marginTop: 3,
  },

  distanceText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },

  /*
   * NEW:
   * View Details button
   */
  detailsButton: {
    marginTop: 14,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
  },

  detailsButtonText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "800",
  },

  swipeLabel: {
    position: "absolute",
    top: 35,
    zIndex: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 3,
    borderRadius: 8,
  },

  interestedLabel: {
    left: 25,
    borderColor: "#C94E5B",
    transform: [{ rotate: "-12deg" }],
  },

  skipLabel: {
    right: 25,
    borderColor: "#A45B63",
    transform: [{ rotate: "12deg" }],
  },

  interestedText: {
    color: "#C94E5B",
    fontWeight: "900",
    fontSize: 18,
  },

  skipText: {
    color: "#A45B63",
    fontWeight: "900",
    fontSize: 18,
  },

  actions: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 26,
    paddingBottom: 18,
    paddingTop: 10,
  },

  actionButton: {
    width: 62,
    height: 62,
    borderRadius: 31,
    justifyContent: "center",
    alignItems: "center",
  },

  skipButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#E3E0DB",
  },

  interestedButton: {
    backgroundColor: "#E85D68",
    shadowColor: "#E85D68",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },

  skipButtonText: {
    color: "#A45B63",
    fontSize: 28,
    fontWeight: "700",
  },

  interestedButtonText: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "800",
  },

  emptyCard: {
    width: width - 60,
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    padding: 35,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D8D5CF",
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },

  emptyMark: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#F0EFEC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 15,
  },

  emptyMarkText: {
    color: "#4A4844",
    fontSize: 24,
    fontWeight: "500",
  },

  emptyTitle: {
    color: "#171717",
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },

  emptyText: {
    color: "#6D6A66",
    fontSize: 14,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 21,
  },

  refreshButton: {
    marginTop: 20,
    backgroundColor: "#E85D68",
    paddingHorizontal: 25,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },

  refreshText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },

  errorBox: {
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8D5CF",
  },

  errorText: {
    color: "#686560",
    fontSize: 13,
    textAlign: "center",
  },

  retryButton: {
    alignSelf: "center",
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 7,
    backgroundColor: "#171717",
    borderRadius: 15,
  },

  retryText: {
    color: "#F7F6F3",
    fontWeight: "800",
  },

  authOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(247, 246, 243, 0.985)",
    zIndex: 100,
  },

  authKeyboard: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 22,
  },

  authCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    padding: 24,
    shadowColor: "#000000",
    shadowOpacity: 0.10,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },

  authLogo: {
    color: "#171717",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 3,
    textAlign: "center",
  },

  authTitle: {
    color: "#171717",
    fontSize: 25,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 18,
  },

  authSubtitle: {
    color: "#6D6A66",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
    marginBottom: 20,
  },

  authInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
    borderRadius: 14,
    color: "#171717",
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 15,
    marginBottom: 11,
  },

  authError: {
    color: "#77736D",
    fontSize: 13,
    textAlign: "center",
    marginBottom: 10,
  },

  authButton: {
    backgroundColor: "#E85D68",
    borderRadius: 15,
    minHeight: 50,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },

  authButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
  },

  authSwitch: {
    alignItems: "center",
    paddingVertical: 15,
  },

  authSwitchText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },
});