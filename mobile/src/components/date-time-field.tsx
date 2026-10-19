import React, { useState } from "react";
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";

type Props = {
  value: Date | null;
  onChange: (value: Date) => void;
  /** Earliest selectable moment. Defaults to "now". */
  minimumDate?: Date;
};

export function formatDateTime(date: Date): string {
  return date.toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function defaultStart(): Date {
  const next = new Date();
  next.setSeconds(0, 0);
  next.setMinutes(0);
  next.setHours(next.getHours() + 1);
  return next;
}

/**
 * Cross-platform date + time picker field.
 *
 * - Android: opens the native date dialog, then the native time dialog.
 * - iOS: shows the native inline date & time picker inside a modal.
 * - Web: falls back to a plain text input (datetime-local style).
 */
export default function DateTimeField({
  value,
  onChange,
  minimumDate,
}: Props) {
  const minimum = minimumDate ?? new Date();
  const current = value ?? defaultStart();

  const [androidMode, setAndroidMode] = useState<"date" | "time" | null>(null);
  const [iosVisible, setIosVisible] = useState(false);
  const [draft, setDraft] = useState<Date>(current);

  function open() {
    if (Platform.OS === "ios") {
      setDraft(current);
      setIosVisible(true);
      return;
    }

    setDraft(current);
    setAndroidMode("date");
  }

  function handleAndroid(event: DateTimePickerEvent, selected?: Date) {
    const mode = androidMode;
    setAndroidMode(null);

    if (event.type === "dismissed" || !selected) {
      return;
    }

    if (mode === "date") {
      const merged = new Date(draft);
      merged.setFullYear(
        selected.getFullYear(),
        selected.getMonth(),
        selected.getDate()
      );
      setDraft(merged);
      setAndroidMode("time");
      return;
    }

    const merged = new Date(draft);
    merged.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
    setDraft(merged);
    onChange(merged);
  }

  if (Platform.OS === "web") {
    return (
      <TextInput
        style={styles.field}
        value={value ? formatDateTime(value) : ""}
        placeholder="e.g. 2026-09-18 18:00"
        placeholderTextColor="#80685A"
        onChangeText={(text) => {
          const parsed = new Date(text);
          if (!Number.isNaN(parsed.getTime())) {
            onChange(parsed);
          }
        }}
      />
    );
  }

  return (
    <>
      <TouchableOpacity
        style={styles.field}
        onPress={open}
        activeOpacity={0.8}
      >
        <Text style={styles.fieldIcon}>◷</Text>

        <Text
          style={[
            styles.fieldText,
            !value && styles.fieldPlaceholder,
          ]}
        >
          {value ? formatDateTime(value) : "Pick a date & time"}
        </Text>
      </TouchableOpacity>

      {/* ANDROID: native dialog, date then time */}
      {Platform.OS === "android" && androidMode && (
        <DateTimePicker
          value={draft}
          mode={androidMode}
          minimumDate={androidMode === "date" ? minimum : undefined}
          is24Hour={false}
          onChange={handleAndroid}
        />
      )}

      {/* iOS: inline picker inside a modal */}
      {Platform.OS === "ios" && (
        <Modal
          visible={iosVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIosVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>When is it?</Text>

              <DateTimePicker
                value={draft}
                mode="datetime"
                display="spinner"
                minimumDate={minimum}
                themeVariant="light"
                textColor="#171717"
                accentColor="#E85D68"
                onChange={(_event, selected) => {
                  if (selected) {
                    setDraft(selected);
                  }
                }}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalCancel}
                  onPress={() => setIosVisible(false)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalConfirm}
                  onPress={() => {
                    setIosVisible(false);
                    onChange(draft);
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.modalConfirmText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 51,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    color: "#171717",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
  },

  fieldIcon: {
    color: "#E85D68",
    fontSize: 17,
    marginRight: 8,
  },

  fieldText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
    flex: 1,
  },

  fieldPlaceholder: {
    color: "#9A968F",
    fontSize: 13,
    fontWeight: "700",
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    paddingHorizontal: 22,
  },

  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 18,
  },

  modalTitle: {
    color: "#171717",
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 6,
  },

  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },

  modalCancel: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    paddingVertical: 13,
    alignItems: "center",
  },

  modalCancelText: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "700",
  },

  modalConfirm: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: "#171717",
    paddingVertical: 13,
    alignItems: "center",
  },

  modalConfirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
