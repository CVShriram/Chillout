
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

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
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);

  const [showFilters, setShowFilters] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);

  const position = useRef(new Animated.ValueXY()).current;

  useEffect(() => {
    fetchActivities([]);
  }, []);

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
      toValue: { x: 0, y: 0 },
      useNativeDriver: true,
    }).start();
  }

  function swipeCard(direction: "left" | "right") {
    const destination =
      direction === "right" ? width * 1.5 : -width * 1.5;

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
      onStartShouldSetPanResponder: () => true,

      onPanResponderMove: (_, gesture) => {
        position.setValue({
          x: gesture.dx,
          y: gesture.dy,
        });
      },

      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx > SWIPE_THRESHOLD) {
          swipeCard("right");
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

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color="#E8B84A"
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

      <View style={styles.header}>
        <View>
          <Text style={styles.logo}>HANGOUT</Text>
          <Text style={styles.subtitle}>
            Find your people.
          </Text>
        </View>

        <TouchableOpacity style={styles.profileButton}>
          <Text style={styles.profileText}>●</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.filters}>

        <TouchableOpacity
          style={[
            styles.filter,
            styles.activeFilter,
          ]}
          onPress={() => setShowFilters(true)}
        >
          <Text style={styles.activeFilterText}>
            For You
            {selectedTypes.length > 0
              ? " • " + selectedTypes.length
              : ""}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.filter}>
          <Text style={styles.filterText}>
            Nearby
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.filter}>
          <Text style={styles.filterText}>
            Popular
          </Text>
        </TouchableOpacity>

      </View>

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
                >

                  <Text style={styles.typeEmoji}>
                    {activity.emoji}
                  </Text>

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
            >
              <Text style={styles.clearButtonText}>
                Clear
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.applyButton}
              onPress={applyFilters}
            >
              <Text style={styles.applyButtonText}>
                Apply Filters
              </Text>
            </TouchableOpacity>

          </View>

        </View>
      )}

      {error !== "" && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>
            {error}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => fetchActivities(selectedTypes)}
          >
            <Text style={styles.retryText}>
              Retry
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.cardArea}>

        {activities.length === 0 ? (

          <View style={styles.emptyCard}>

            <Text style={styles.emptyEmoji}>
              ✨
            </Text>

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
            >
              <Text style={styles.refreshText}>
                Show All
              </Text>
            </TouchableOpacity>

          </View>

        ) : currentIndex >= activities.length ? (

          <View style={styles.emptyCard}>

            <Text style={styles.emptyEmoji}>
              🎉
            </Text>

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
            >
              <Text style={styles.refreshText}>
                Find More
              </Text>
            </TouchableOpacity>

          </View>

        ) : (

          <>

            {currentIndex + 1 < activities.length && (
              <View
                style={[
                  styles.card,
                  styles.nextCard,
                ]}
              >

                <View style={styles.imagePlaceholder}>
                  <Text style={styles.bigEmoji}>
                    {emojiForActivity(
                      activities[currentIndex + 1]
                        .activity_type
                    )}
                  </Text>
                </View>

                <View style={styles.cardContent}>
                  <Text style={styles.cardTitle}>
                    {activities[currentIndex + 1].title}
                  </Text>
                </View>

              </View>
            )}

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

              <Animated.View
                style={[
                  styles.swipeLabel,
                  styles.interestedLabel,
                  {
                    opacity:
                      interestedOpacity,
                  },
                ]}
              >
                <Text style={styles.interestedText}>
                  INTERESTED
                </Text>
              </Animated.View>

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

              <View style={styles.imagePlaceholder}>
                <Text style={styles.bigEmoji}>
                  {emojiForActivity(
                    currentActivity.activity_type
                  )}
                </Text>
              </View>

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

              </View>

            </Animated.View>

          </>
        )}

      </View>

      {currentIndex < activities.length && (
        <View style={styles.actions}>

          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.skipButton,
            ]}
            onPress={() => swipeCard("left")}
          >
            <Text style={styles.skipButtonText}>
              ✕
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.interestedButton,
            ]}
            onPress={() => swipeCard("right")}
          >
            <Text style={styles.interestedButtonText}>
              ♥
            </Text>
          </TouchableOpacity>

        </View>
      )}

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({

  container: {
    flex: 1,
    backgroundColor: "#2B1810",
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    color: "#F5EBDD",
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
    color: "#E8B84A",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 3,
  },

  subtitle: {
    color: "#C9AFA0",
    fontSize: 13,
    marginTop: 2,
  },

  profileButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#513020",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  profileText: {
    color: "#E8B84A",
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
    backgroundColor: "#3B2419",
  },

  activeFilter: {
    backgroundColor: "#E8B84A",
  },

  filterText: {
    color: "#C9AFA0",
    fontSize: 13,
    fontWeight: "600",
  },

  activeFilterText: {
    color: "#2B1810",
    fontSize: 13,
    fontWeight: "800",
  },

  filterPanel: {
    marginHorizontal: 18,
    marginBottom: 8,
    padding: 18,
    borderRadius: 22,
    backgroundColor: "#3B2419",
    borderWidth: 1,
    borderColor: "#6D4834",
    zIndex: 20,
  },

  filterHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  filterTitle: {
    color: "#F8EBDD",
    fontSize: 20,
    fontWeight: "800",
  },

  filterSubtitle: {
    color: "#C9AFA0",
    fontSize: 12,
    marginTop: 3,
  },

  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#513020",
    justifyContent: "center",
    alignItems: "center",
  },

  closeText: {
    color: "#C9AFA0",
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
    backgroundColor: "#513020",
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  selectedTypeOption: {
    backgroundColor: "#E8B84A",
    borderColor: "#E8B84A",
  },

  typeEmoji: {
    fontSize: 21,
    marginRight: 8,
  },

  typeOptionText: {
    color: "#F5EBDD",
    fontSize: 13,
    fontWeight: "700",
    flex: 1,
  },

  selectedTypeOptionText: {
    color: "#2B1810",
  },

  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#2B1810",
    justifyContent: "center",
    alignItems: "center",
  },

  checkText: {
    color: "#E8B84A",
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
    backgroundColor: "#513020",
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  clearButtonText: {
    color: "#C9AFA0",
    fontWeight: "800",
  },

  applyButton: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 15,
    alignItems: "center",
    backgroundColor: "#E8B84A",
  },

  applyButtonText: {
    color: "#2B1810",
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
    height: "90%",
    backgroundColor: "#3B2419",
    borderRadius: 28,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  nextCard: {
    transform: [{ scale: 0.96 }],
    opacity: 0.6,
  },

  imagePlaceholder: {
    height: "45%",
    backgroundColor: "#513020",
    justifyContent: "center",
    alignItems: "center",
  },

  bigEmoji: {
    fontSize: 90,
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
    color: "#F8EBDD",
    fontSize: 25,
    fontWeight: "800",
  },

  typeBadge: {
    backgroundColor: "#E8B84A",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },

  typeText: {
    color: "#2B1810",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },

  description: {
    color: "#D8C4B7",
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
    color: "#E7D7CC",
    fontSize: 14,
    flex: 1,
  },

  distanceRow: {
    marginTop: 3,
  },

  distanceText: {
    color: "#E8B84A",
    fontSize: 13,
    fontWeight: "700",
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
    borderColor: "#E8B84A",
    transform: [{ rotate: "-12deg" }],
  },

  skipLabel: {
    right: 25,
    borderColor: "#D47B61",
    transform: [{ rotate: "12deg" }],
  },

  interestedText: {
    color: "#E8B84A",
    fontWeight: "900",
    fontSize: 18,
  },

  skipText: {
    color: "#D47B61",
    fontWeight: "900",
    fontSize: 18,
  },

  actions: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 30,
    paddingBottom: 18,
    paddingTop: 10,
  },

  actionButton: {
    width: 65,
    height: 65,
    borderRadius: 33,
    justifyContent: "center",
    alignItems: "center",
  },

  skipButton: {
    backgroundColor: "#3B2419",
    borderWidth: 2,
    borderColor: "#6D4834",
  },

  interestedButton: {
    backgroundColor: "#E8B84A",
  },

  skipButtonText: {
    color: "#D47B61",
    fontSize: 28,
    fontWeight: "700",
  },

  interestedButtonText: {
    color: "#2B1810",
    fontSize: 30,
    fontWeight: "800",
  },

  emptyCard: {
    width: width - 60,
    backgroundColor: "#3B2419",
    borderRadius: 28,
    padding: 35,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#6D4834",
  },

  emptyEmoji: {
    fontSize: 60,
    marginBottom: 15,
  },

  emptyTitle: {
    color: "#F8EBDD",
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
  },

  emptyText: {
    color: "#C9AFA0",
    fontSize: 14,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 21,
  },

  refreshButton: {
    marginTop: 20,
    backgroundColor: "#E8B84A",
    paddingHorizontal: 25,
    paddingVertical: 12,
    borderRadius: 20,
  },

  refreshText: {
    color: "#2B1810",
    fontWeight: "800",
  },

  errorBox: {
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#513020",
    borderWidth: 1,
    borderColor: "#8A5544",
  },

  errorText: {
    color: "#F0C6B8",
    fontSize: 13,
    textAlign: "center",
  },

  retryButton: {
    alignSelf: "center",
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 7,
    backgroundColor: "#E8B84A",
    borderRadius: 15,
  },

  retryText: {
    color: "#2B1810",
    fontWeight: "800",
  },
});

