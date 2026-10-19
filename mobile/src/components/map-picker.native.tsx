import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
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
  type Coords,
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
  const resolveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameTouched = useRef(false);

  const [center, setCenter] = useState<Coords>(initial ?? FALLBACK_COORDS);
  const [name, setName] = useState("");
  const [resolving, setResolving] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const start = initial ?? FALLBACK_COORDS;

    nameTouched.current = false;
    setCenter(start);
    setName("");
    void resolveName(start);

    return () => {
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

      if (!nameTouched.current) {
        setName(resolved || formatCoords(coords));
      }
    } catch {
      if (!nameTouched.current) {
        setName(formatCoords(coords));
      }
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
    scheduleResolve(next);
  }

  async function useMyLocation() {
    setLocating(true);

    try {
      const coords = await getCurrentCoords();

      if (coords) {
        setCenter(coords);
        mapRef.current?.animateToRegion(
          {
            ...coords,
            latitudeDelta: DEFAULT_DELTA,
            longitudeDelta: DEFAULT_DELTA,
          },
          500
        );

        nameTouched.current = false;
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
      name: name.trim() || formatCoords(center),
    });
  }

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
        </View>

        <View style={styles.sheet}>
          <View style={styles.nameRow}>
            <TextInput
              value={name}
              onChangeText={(text) => {
                nameTouched.current = true;
                setName(text);
              }}
              placeholder="Location name"
              placeholderTextColor="#9A968F"
              style={styles.nameInput}
            />

            {resolving ? (
              <ActivityIndicator
                style={styles.nameSpinner}
                color="#E85D68"
              />
            ) : null}
          </View>

          <Text style={styles.hint}>
            Drag the map so the pin sits on your spot, then confirm.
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

  sheet: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 30,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EFECE6",
  },

  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
    height: 51,
    paddingHorizontal: 14,
  },

  nameInput: {
    flex: 1,
    color: "#171717",
    fontSize: 13,
    fontWeight: "600",
    height: "100%",
  },

  nameSpinner: {
    marginLeft: 10,
  },

  hint: {
    color: "#9A968F",
    fontSize: 11,
    marginTop: 8,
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
