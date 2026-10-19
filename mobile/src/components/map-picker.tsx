import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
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
  const start = initial ?? FALLBACK_COORDS;

  const [latitude, setLatitude] = useState(String(start.latitude));
  const [longitude, setLongitude] = useState(String(start.longitude));
  const [name, setName] = useState("");
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (visible) {
      const next = initial ?? FALLBACK_COORDS;
      setLatitude(String(next.latitude));
      setLongitude(String(next.longitude));
      setName("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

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
      name: name.trim() || formatCoords({ latitude: lat, longitude: lng }),
    });
  }

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>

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
