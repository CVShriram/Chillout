import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  formatCoords,
  getCurrentCoords,
  reverseGeocodeName,
  searchPlaces,
  type PlaceSuggestion,
} from "@/lib/geo";
import {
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
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = initial ?? FALLBACK_COORDS;

  const [latitude, setLatitude] = useState(String(start.latitude));
  const [longitude, setLongitude] = useState(String(start.longitude));
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (visible) {
      const next = initial ?? FALLBACK_COORDS;
      setLatitude(String(next.latitude));
      setLongitude(String(next.longitude));
      setName("");
      setQuery("");
      setSuggestions([]);
      setShowSuggestions(false);
    }

    return () => {
      if (searchTimer.current) {
        clearTimeout(searchTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function runSearch(text: string) {
    setSearching(true);
    setShowSuggestions(true);

    try {
      const results = await searchPlaces(text, initial ?? FALLBACK_COORDS);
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
    setLatitude(String(suggestion.latitude));
    setLongitude(String(suggestion.longitude));
    setName(suggestion.name);
    setQuery(suggestion.name);
    setShowSuggestions(false);
    setSuggestions([]);
  }

  async function useMyLocation() {
    setLocating(true);

    try {
      const coords = await getCurrentCoords();

      if (coords) {
        setLatitude(String(coords.latitude));
        setLongitude(String(coords.longitude));

        try {
          setName(await reverseGeocodeName(coords));
        } catch {
          setName("");
        }
      }
    } catch {
      // Ignore; user can type coordinates.
    } finally {
      setLocating(false);
    }
  }

  function handleConfirm() {
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return;
    }

    onConfirm({
      latitude: lat,
      longitude: lng,
      name:
        name.trim() ||
        query.trim() ||
        formatCoords({ latitude: lat, longitude: lng }),
    });
  }

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>

          <Text style={styles.label}>SEARCH PLACE</Text>
          <TextInput
            value={query}
            onChangeText={handleQueryChange}
            placeholder="e.g. club name, landmark, city, road"
            placeholderTextColor="#9A968F"
            style={styles.input}
          />

          {showSuggestions ? (
            <View style={styles.suggestionsPanel}>
              <ScrollView style={styles.suggestionsScroll}>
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
                        <Text style={styles.suggestionName} numberOfLines={1}>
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

          <Text style={styles.label}>LOCATION NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. VIT Chennai"
            placeholderTextColor="#9A968F"
            style={styles.input}
          />

          <View style={styles.row}>
            <View style={styles.half}>
              <Text style={styles.label}>LATITUDE</Text>
              <TextInput
                value={latitude}
                onChangeText={setLatitude}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>

            <View style={styles.half}>
              <Text style={styles.label}>LONGITUDE</Text>
              <TextInput
                value={longitude}
                onChangeText={setLongitude}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
          </View>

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

          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onCancel}
              activeOpacity={0.8}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.confirmButton}
              onPress={handleConfirm}
              activeOpacity={0.85}
            >
              <Text style={styles.confirmButtonText}>{confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
  },

  card: {
    width: 420,
    maxWidth: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 20,
  },

  title: {
    color: "#171717",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 14,
  },

  label: {
    color: "#8A867F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 6,
  },

  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    color: "#171717",
    paddingHorizontal: 13,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 12,
  },

  suggestionsPanel: {
    marginBottom: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    overflow: "hidden",
  },

  suggestionsScroll: {
    maxHeight: 220,
  },

  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#F1EEE8",
  },

  suggestionIcon: {
    fontSize: 15,
    marginRight: 10,
  },

  suggestionInfo: {
    flex: 1,
  },

  suggestionName: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },

  suggestionAddress: {
    color: "#8A867F",
    fontSize: 11,
    marginTop: 2,
  },

  suggestionDistance: {
    color: "#E85D68",
    fontSize: 11,
    fontWeight: "800",
    marginLeft: 8,
  },

  emptyResult: {
    paddingHorizontal: 13,
    paddingVertical: 16,
  },

  emptyResultText: {
    color: "#8A867F",
    fontSize: 12,
    textAlign: "center",
  },

  row: {
    flexDirection: "row",
    gap: 10,
  },

  half: {
    flex: 1,
  },

  locateButton: {
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#F7F6F3",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  locateButtonText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },

  actions: {
    flexDirection: "row",
    gap: 10,
  },

  cancelButton: {
    flex: 1,
    height: 50,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    alignItems: "center",
    justifyContent: "center",
  },

  cancelButtonText: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "700",
  },

  confirmButton: {
    flex: 1,
    height: 50,
    borderRadius: 13,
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
