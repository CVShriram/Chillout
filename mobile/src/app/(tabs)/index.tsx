import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ApiError, apiFetch } from "@/lib/api";
import {
  ACTIVITY_PRESETS,
  emojiForActivity,
  mergeActivityTypes,
} from "@/lib/activity-types";
import { useAuth } from "@/lib/auth-context";
import { parseServerDate } from "@/lib/date";
import { useViewerLocation } from "@/lib/location-context";
import {
  getCurrentLocationWithName,
  type Coords,
} from "@/lib/geo";
import AuthForm from "@/components/auth-form";
import MapPicker from "@/components/map-picker";

const { width } = Dimensions.get("window");

const RADIUS_KM = 25;


function nearbyPath(coords: Coords) {
  return (
    "/activities/nearby?latitude=" +
    coords.latitude +
    "&longitude=" +
    coords.longitude +
    "&radius_km=" +
    RADIUS_KM
  );
}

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
  distance_km: number | null;
};

const ACTIVITY_TYPES = ACTIVITY_PRESETS.map((preset) => preset.name);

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

export default function HomeScreen() {
  const router = useRouter();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [requestedIds, setRequestedIds] = useState<number[]>([]);
  const [expressingId, setExpressingId] = useState<number | null>(null);

  const [showFilters, setShowFilters] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [typeOptions, setTypeOptions] = useState<string[]>(ACTIVITY_TYPES);

  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [locating, setLocating] = useState(false);

  const { token, initializing } = useAuth();
  const {
    viewerLocation,
    loading: locationLoading,
    setViewerLocation,
  } = useViewerLocation();

  useEffect(() => {
    if (viewerLocation) {
      fetchActivities([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerLocation?.latitude, viewerLocation?.longitude]);

  async function useMyLocation() {
    setLocating(true);

    try {
      const location = await getCurrentLocationWithName();

      if (location) {
        await setViewerLocation(location);
      } else {
        Alert.alert(
          "Location unavailable",
          "We couldn't get your location. Please allow location access or pick a spot on the map."
        );
      }
    } catch {
      Alert.alert(
        "Location unavailable",
        "Something went wrong getting your location. Try picking a spot on the map."
      );
    } finally {
      setLocating(false);
    }
  }

  async function expressInterest(activityId: number) {
    if (!token) {
      Alert.alert("Sign in required", "Please sign in to express interest.");
      return;
    }

    if (requestedIds.includes(activityId)) {
      return;
    }

    try {
      setExpressingId(activityId);

      await apiFetch(`/activities/${activityId}/interest`, {
        method: "POST",
        token,
      });

      setRequestedIds((ids) =>
        ids.includes(activityId) ? ids : [...ids, activityId]
      );
    } catch (err) {
      console.log("INTEREST ERROR:", err);

      if (err instanceof ApiError && err.status === 401) {
        Alert.alert("Session expired", "Please sign in again.");
        return;
      }

      Alert.alert(
        "Could not send interest",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setExpressingId(null);
    }
  }

  async function fetchActivities(types: string[]) {
    if (!viewerLocation) {
      return;
    }

    try {
      setLoading(true);
      setError("");

      let path = nearbyPath(viewerLocation);

      if (types.length > 0) {
        path =
          path +
          "&activity_type=" +
          encodeURIComponent(types.join(","));
      }

      console.log("FETCHING:", path);

      const data = await apiFetch<Activity[]>(path, { auth: false });

      setActivities(data);
      setTypeOptions((current) =>
        mergeActivityTypes(
          current,
          data.map((activity) => activity.activity_type)
        )
      );
    } catch (err) {
      console.log("API ERROR:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Could not connect to the server. Make sure FastAPI is running."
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

  async function refresh() {
    setRefreshing(true);

    try {
      await fetchActivities(selectedTypes);
    } finally {
      setRefreshing(false);
    }
  }

  if (initializing || locationLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color="#171717"
          />

          <Text style={styles.loadingText}>
            Getting things ready...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!viewerLocation) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.locationGate}>
          <Text style={styles.locationGateEmoji}>📍</Text>

          <Text style={styles.locationGateTitle}>
            Where are you?
          </Text>

          <Text style={styles.locationGateText}>
            Set your location and we'll show you the
            hangouts closest to you first.
          </Text>

          <TouchableOpacity
            style={styles.locationGatePrimary}
            onPress={useMyLocation}
            activeOpacity={0.85}
            disabled={locating}
          >
            {locating ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.locationGatePrimaryText}>
                Use my current location
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.locationGateSecondary}
            onPress={() => setShowLocationPicker(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.locationGateSecondaryText}>
              Choose on map
            </Text>
          </TouchableOpacity>
        </View>

        <MapPicker
          visible={showLocationPicker}
          title="Set your location"
          confirmLabel="Use this location"
          onCancel={() => setShowLocationPicker(false)}
          onConfirm={async (location) => {
            setShowLocationPicker(false);
            await setViewerLocation(location);
          }}
        />
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color="#171717"
          />

          <Text style={styles.loadingText}>
            Finding hangouts near you...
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
            CHILLOUT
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

      {/* LOCATION BAR */}
      <TouchableOpacity
        style={styles.locationBar}
        onPress={() => setShowLocationPicker(true)}
        activeOpacity={0.8}
      >
        <Text style={styles.locationBarIcon}>📍</Text>

        <Text style={styles.locationBarText} numberOfLines={1}>
          {viewerLocation.name}
        </Text>

        <Text style={styles.locationBarChange}>Change</Text>
      </TouchableOpacity>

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
            {typeOptions.map((typeName) => {
              const selected =
                selectedTypes.includes(typeName);

              return (
                <TouchableOpacity
                  key={typeName}
                  style={[
                    styles.typeOption,
                    selected
                      ? styles.selectedTypeOption
                      : null,
                  ]}
                  onPress={() =>
                    toggleActivityType(typeName)
                  }
                  activeOpacity={0.8}
                >
                  <View style={styles.typeInitial}>
                    <Text style={styles.typeInitialText}>
                      {typeName.charAt(0)}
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
                    {typeName}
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

      {/* FEED */}
      {activities.length === 0 ? (
        <View style={styles.cardArea}>
          <View style={styles.emptyCard}>
            <View style={styles.emptyMark}>
              <Text style={styles.emptyMarkText}>—</Text>
            </View>

            <Text style={styles.emptyTitle}>
              No hangouts nearby
            </Text>

            <Text style={styles.emptyText}>
              There aren't any activities matching
              your filters. Try a different location
              or clear your filters.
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
        </View>
      ) : (
        <ScrollView
          style={styles.feed}
          contentContainerStyle={styles.feedContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor="#171717"
            />
          }
        >
          {activities.map((activity) => {
            const requested = requestedIds.includes(activity.id);
            const expressing = expressingId === activity.id;

            return (
              <View key={activity.id} style={styles.feedCard}>
                <View
                  style={[
                    styles.imagePlaceholder,
                    styles.feedImage,
                  ]}
                >
                  <Text style={styles.activityVisualLabel}>
                    {`${emojiForActivity(activity.activity_type)}  ${activity.activity_type.toUpperCase()}`}
                  </Text>
                </View>

                <View style={styles.cardContent}>
                  <View style={styles.titleRow}>
                    <Text style={styles.cardTitle}>
                      {activity.title}
                    </Text>

                    <View style={styles.typeBadge}>
                      <Text style={styles.typeText}>
                        {activity.activity_type}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.description}>
                    {activity.description ||
                      "Come join this hangout!"}
                  </Text>

                  <View style={styles.infoRow}>
                    <Text style={styles.infoIcon}>📍</Text>

                    <Text style={styles.infoText}>
                      {activity.location_name || "Location nearby"}
                    </Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={styles.infoIcon}>🕐</Text>

                    <Text style={styles.infoText}>
                      {formatDate(activity.start_time)}
                    </Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={styles.infoIcon}>👥</Text>

                    <Text style={styles.infoText}>
                      {activity.member_count} / {activity.max_members}{" "}
                      members
                    </Text>
                  </View>

                  <View style={styles.distanceRow}>
                    <Text style={styles.distanceText}>
                      {typeof activity.distance_km === "number"
                        ? `${activity.distance_km.toFixed(1)} km away`
                        : "Location to be decided"}
                    </Text>
                  </View>

                  <View style={styles.feedActions}>
                    <TouchableOpacity
                      style={[
                        styles.interestButton,
                        requested && styles.interestButtonDone,
                      ]}
                      onPress={() => expressInterest(activity.id)}
                      activeOpacity={0.85}
                      disabled={requested || expressing}
                    >
                      {expressing ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text
                          style={[
                            styles.interestButtonText,
                            requested && styles.interestButtonTextDone,
                          ]}
                        >
                          {requested ? "Requested ✓" : "♥  I'm interested"}
                        </Text>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.detailsButtonSmall}
                      onPress={() =>
                        router.push({
                          pathname: "/activity/[id]",
                          params: { id: String(activity.id) },
                        })
                      }
                      activeOpacity={0.8}
                    >
                      <Text style={styles.detailsButtonSmallText}>
                        Details
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}

          <Text style={styles.feedFooter}>
            You're all caught up — scroll back up anytime.
          </Text>
        </ScrollView>
      )}

      {/* CHANGE LOCATION */}
      <MapPicker
        visible={showLocationPicker}
        initial={viewerLocation}
        title="Set your location"
        confirmLabel="Use this location"
        onCancel={() => setShowLocationPicker(false)}
        onConfirm={async (location) => {
          setShowLocationPicker(false);
          await setViewerLocation(location);
        }}
      />

      {/* AUTH OVERLAY */}
      {!token && !initializing && (
        <View style={styles.authOverlay}>
          <KeyboardAvoidingView
            style={styles.authKeyboard}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <AuthForm onSuccess={() => fetchActivities(selectedTypes)} />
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

  locationGate: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 34,
  },

  locationGateEmoji: {
    fontSize: 54,
    marginBottom: 16,
  },

  locationGateTitle: {
    color: "#171717",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: -0.4,
    marginBottom: 8,
  },

  locationGateText: {
    color: "#6D6A66",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 28,
  },

  locationGatePrimary: {
    width: "100%",
    height: 56,
    borderRadius: 16,
    backgroundColor: "#E85D68",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  locationGatePrimaryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  locationGateSecondary: {
    width: "100%",
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E3E0DB",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },

  locationGateSecondaryText: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "800",
  },

  locationBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
  },

  locationBarIcon: {
    fontSize: 14,
    marginRight: 7,
  },

  locationBarText: {
    flex: 1,
    color: "#171717",
    fontSize: 12,
    fontWeight: "700",
  },

  locationBarChange: {
    color: "#E85D68",
    fontSize: 11,
    fontWeight: "800",
    marginLeft: 8,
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
    minWidth: 140,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
    flexGrow: 1,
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
    flexWrap: "wrap",
    gap: 10,
    marginTop: 16,
  },

  clearButton: {
    flexGrow: 1,
    flexBasis: 110,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
  },

  clearButtonText: {
    color: "#6D6A66",
    fontWeight: "800",
  },

  applyButton: {
    flexGrow: 2,
    flexBasis: 160,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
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

  feed: {
    flex: 1,
  },

  feedContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 16,
  },

  feedCard: {
    width: width - 36,
    alignSelf: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#D8D5CF",
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },

  feedImage: {
    height: 120,
  },

  feedActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 16,
  },

  interestButton: {
    flexGrow: 1,
    flexBasis: 180,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "#E85D68",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: "#E85D68",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },

  interestButtonDone: {
    backgroundColor: "#F0EFEC",
    shadowOpacity: 0,
    elevation: 0,
    borderWidth: 1,
    borderColor: "#D8D5CF",
  },

  interestButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },

  interestButtonTextDone: {
    color: "#686560",
  },

  detailsButtonSmall: {
    flexGrow: 1,
    flexBasis: 110,
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },

  detailsButtonSmallText: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "800",
  },

  feedFooter: {
    textAlign: "center",
    color: "#9A968F",
    fontSize: 13,
    marginTop: 8,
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
});