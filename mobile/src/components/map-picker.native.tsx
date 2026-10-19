import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { type Region } from "react-native-maps";

import {
  formatCoords,
  getCurrentCoords,
  reverseGeocodeName,
  searchPlaces,
  type Coords,
  type PlaceSuggestion,
} from "@/lib/geo";
import {
  DEFAULT_DELTA,
  FALLBACK_COORDS,
  type MapPickerProps,
} from "@/components/map-picker.types";

export default function MapPicker({
  visible,
  initial,
  title = "Choose a location",
  confirmLabel = "Confirm location",
  onCancel,
  onConfirm,
}: MapPickerProps) {
  const mapRef = useRef<MapView | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressResolve = useRef(false);
  const nearRef = useRef<Coords>(initial ?? FALLBACK_COORDS);

  const [center, setCenter] = useState<Coords>(initial ?? FALLBACK_COORDS);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const start = initial ?? FALLBACK_COORDS;

    nearRef.current = start;
    suppressResolve.current = false;
    setCenter(start);
    setQuery("");
    setSuggestions([]);
    setShowSuggestions(false);
    void resolveName(start);

    return () => {
      if (searchTimer.current) {
        clearTimeout(searchTimer.current);
      }
      if (resolveTimer.current) {
        clearTimeout(resolveTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function resolveName(coords: Coords) {
    setResolving(true);

    try {
      const resolved = await reverseGeocodeName(coords);
      setQuery(resolved || formatCoords(coords));
    } catch {
      setQuery(formatCoords(coords));
    } finally {
      setResolving(false);
    }
  }

  function scheduleResolve(coords: Coords) {
    if (resolveTimer.current) {
      clearTimeout(resolveTimer.current);
    }

    resolveTimer.current = setTimeout(() => {
      void resolveName(coords);
    }, 600);
  }

  function handleRegionChangeComplete(region: Region) {
    const next = {
      latitude: region.latitude,
      longitude: region.longitude,
    };

    setCenter(next);

    if (suppressResolve.current) {
      suppressResolve.current = false;
      return;
    }

    scheduleResolve(next);
  }

  async function runSearch(text: string) {
    setSearching(true);
    setShowSuggestions(true);

    try {
      const results = await searchPlaces(text, nearRef.current);
      setSuggestions(results);
    } catch {
      setSuggestions([]);
    } finally {
      setSearching(false);
    }
  }

  function handleQueryChange(text: string) {
    setQuery(text);

    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
    }

    const trimmed = text.trim();

    if (trimmed.length < 3) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    searchTimer.current = setTimeout(() => {
      void runSearch(trimmed);
    }, 400);
  }

  function selectSuggestion(suggestion: PlaceSuggestion) {
    Keyboard.dismiss();
    setShowSuggestions(false);
    setSuggestions([]);
    setQuery(suggestion.name);

    const next = {
      latitude: suggestion.latitude,
      longitude: suggestion.longitude,
    };

    setCenter(next);
    suppressResolve.current = true;

    mapRef.current?.animateToRegion(
      {
        ...next,
        latitudeDelta: DEFAULT_DELTA,
        longitudeDelta: DEFAULT_DELTA,
      },
      500
    );
  }

  async function useMyLocation() {
    setLocating(true);

    try {
      const coords = await getCurrentCoords();

      if (coords) {
        nearRef.current = coords;
        setCenter(coords);
        setShowSuggestions(false);

        mapRef.current?.animateToRegion(
          {
            ...coords,
            latitudeDelta: DEFAULT_DELTA,
            longitudeDelta: DEFAULT_DELTA,
          },
          500
        );

        suppressResolve.current = true;
        setQuery("");
        void resolveName(coords);
      }
    } catch {
      // Ignore; user can still pick manually.
    } finally {
      setLocating(false);
    }
  }

  function handleConfirm() {
    onConfirm({
      latitude: center.latitude,
      longitude: center.longitude,
      name: query.trim() || formatCoords(center),
    });
  }

  const showPanel =
    showSuggestions && (searching || query.trim().length >= 3);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onCancel}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onCancel} activeOpacity={0.7}>
            <Text style={styles.headerAction}>Cancel</Text>
          </TouchableOpacity>

          <Text style={styles.headerTitle}>{title}</Text>

          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.mapWrap}>
          <MapView
            ref={mapRef}
            style={styles.map}
            initialRegion={{
              latitude: center.latitude,
              longitude: center.longitude,
              latitudeDelta: DEFAULT_DELTA,
              longitudeDelta: DEFAULT_DELTA,
            }}
            onRegionChangeComplete={handleRegionChangeComplete}
          />

          <View pointerEvents="none" style={styles.pinWrap}>
            <Text style={styles.pin}>📍</Text>
          </View>

          <View style={styles.searchWrap}>
            <View style={styles.searchRow}>
              <Text style={styles.searchIcon}>🔍</Text>

              <TextInput
                value={query}
                onChangeText={handleQueryChange}
                onFocus={() => {
                  if (query.trim().length >= 3) {
                    setShowSuggestions(true);
                  }
                }}
                placeholder="Search club, landmark, area, city or road"
                placeholderTextColor="#9A968F"
                style={styles.searchInput}
                returnKeyType="search"
                onSubmitEditing={() => {
                  const trimmed = query.trim();
                  if (trimmed.length >= 3) {
                    void runSearch(trimmed);
                  }
                }}
              />

              {searching || resolving ? (
                <ActivityIndicator
                  style={styles.searchSpinner}
                  color="#E85D68"
                />
              ) : null}
            </View>

            {showPanel ? (
              <View style={styles.suggestionsPanel}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={styles.suggestionsScroll}
                >
                  {suggestions.length === 0 ? (
                    <View style={styles.emptyResult}>
                      <Text style={styles.emptyResultText}>
                        {searching
                          ? "Searching…"
                          : "No matches. Try a nearby landmark, area or city."}
                      </Text>
                    </View>
                  ) : (
                    suggestions.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.suggestionRow}
                        onPress={() => selectSuggestion(item)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.suggestionIcon}>📍</Text>

                        <View style={styles.suggestionInfo}>
                          <Text
                            style={styles.suggestionName}
                            numberOfLines={1}
                          >
                            {item.name}
                          </Text>

                          {item.address ? (
                            <Text
                              style={styles.suggestionAddress}
                              numberOfLines={1}
                            >
                              {item.address}
                            </Text>
                          ) : null}
                        </View>

                        {typeof item.distanceKm === "number" ? (
                          <Text style={styles.suggestionDistance}>
                            {item.distanceKm.toFixed(1)} km
                          </Text>
                        ) : null}
                      </TouchableOpacity>
                    ))
                  )}
                </ScrollView>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.sheet}>
          <Text style={styles.hint}>
            Search for a place, or drag the map so the pin sits on your spot.
          </Text>

          <TouchableOpacity
            style={styles.locateButton}
            onPress={useMyLocation}
            activeOpacity={0.8}
            disabled={locating}
          >
            {locating ? (
              <ActivityIndicator color="#171717" />
            ) : (
              <Text style={styles.locateButtonText}>
                Use my current location
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.confirmButton}
            onPress={handleConfirm}
            activeOpacity={0.85}
          >
            <Text style={styles.confirmButtonText}>
              {confirmLabel}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 58,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EFECE6",
  },

  headerAction: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "700",
    width: 64,
  },

  headerTitle: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "800",
  },

  headerSpacer: {
    width: 64,
  },

  mapWrap: {
    flex: 1,
  },

  map: {
    flex: 1,
  },

  pinWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },

  pin: {
    fontSize: 40,
    marginBottom: 40,
  },

  searchWrap: {
    position: "absolute",
    top: 14,
    left: 14,
    right: 14,
  },

  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 52,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    shadowColor: "#000000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },

  searchIcon: {
    fontSize: 15,
    marginRight: 8,
  },

  searchInput: {
    flex: 1,
    color: "#171717",
    fontSize: 14,
    fontWeight: "600",
    height: "100%",
  },

  searchSpinner: {
    marginLeft: 8,
  },

  suggestionsPanel: {
    marginTop: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },

  suggestionsScroll: {
    maxHeight: 300,
  },

  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1EEE8",
  },

  suggestionIcon: {
    fontSize: 16,
    marginRight: 12,
  },

  suggestionInfo: {
    flex: 1,
  },

  suggestionName: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "700",
  },

  suggestionAddress: {
    color: "#8A867F",
    fontSize: 12,
    marginTop: 2,
  },

  suggestionDistance: {
    color: "#E85D68",
    fontSize: 12,
    fontWeight: "800",
    marginLeft: 10,
  },

  emptyResult: {
    paddingHorizontal: 14,
    paddingVertical: 18,
  },

  emptyResultText: {
    color: "#8A867F",
    fontSize: 13,
    textAlign: "center",
  },

  sheet: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 30,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EFECE6",
  },

  hint: {
    color: "#9A968F",
    fontSize: 11,
    marginBottom: 14,
  },

  locateButton: {
    height: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#F7F6F3",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },

  locateButtonText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },

  confirmButton: {
    height: 54,
    borderRadius: 15,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },

  confirmButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
