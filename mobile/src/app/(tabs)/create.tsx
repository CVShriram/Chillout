import React, { useState } from "react";
import { useRouter } from "expo-router";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError, apiFetch, clearToken, getToken } from "@/lib/api";
import DateTimeField, {
  formatDateTime,
} from "@/components/date-time-field";
import MapPicker from "@/components/map-picker";
import {
  ACTIVITY_PRESETS,
  MAX_ACTIVITY_TYPE_LENGTH,
  emojiForActivity,
  normalizeActivityType,
} from "@/lib/activity-types";
import type { PickedLocation } from "@/lib/geo";
import { useViewerLocation } from "@/lib/location-context";

export default function CreateScreen() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [activityType, setActivityType] = useState("");
  const [customType, setCustomType] = useState("");
  const [customTypeMode, setCustomTypeMode] = useState(false);
  const [location, setLocation] = useState<PickedLocation | null>(null);
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [maxMembers, setMaxMembers] = useState("8");
  const [isPlanning, setIsPlanning] = useState(false);

  const chosenType = customTypeMode ? customType.trim() : activityType;

  function selectPresetType(name: string) {
    setCustomTypeMode(false);
    setActivityType(name);
  }

  function selectCustomType() {
    setActivityType("");
    setCustomTypeMode(true);
  }

  const router = useRouter();
  const { viewerLocation } = useViewerLocation();
  const [creating, setCreating] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  async function handleCreate() {
    if (!title.trim()) {
      Alert.alert(
        "Missing title",
        "Give your hangout a name first."
      );
      return;
    }

    if (!isPlanning && !chosenType) {
      Alert.alert(
        "Name your activity",
        customTypeMode
          ? "Type what you're planning, or pick one of the suggestions."
          : "Select what kind of hangout you're creating."
      );
      return;
    }

    if (!isPlanning && !location) {
      Alert.alert(
        "Missing location",
        "Pick where the hangout is on the map."
      );
      return;
    }

    if (!isPlanning && !startDate) {
      Alert.alert(
        "Missing time",
        "Pick a date and time for your hangout."
      );
      return;
    }

    if (!isPlanning && startDate && startDate.getTime() <= Date.now()) {
      Alert.alert(
        "Time must be in the future",
        "Choose a date and time that hasn't passed yet."
      );
      return;
    }

    const body: Record<string, unknown> = {
      title: title.trim(),
      description: description.trim() ? description.trim() : null,
      max_members: Number(maxMembers),
    };

    if (chosenType) {
      body.activity_type = normalizeActivityType(chosenType);
    }

    if (location) {
      body.location_name = location.name;
      body.latitude = location.latitude;
      body.longitude = location.longitude;
    }

    if (!isPlanning && startDate) {
      body.start_time = startDate.toISOString();
    }

    const token = await getToken();

    if (!token) {
      Alert.alert(
        "Sign in required",
        "Please sign in before creating a hangout."
      );
      return;
    }

    try {
      setCreating(true);

      await apiFetch("/activities/", {
        method: "POST",
        token,
        body,
      });

      Alert.alert(
        "Hangout created",
        "Your hangout has been saved successfully.",
        [
          {
            text: "View My Hangouts",
            onPress: () => {
              router.replace("/my-hangouts");
            },
          },
        ]
      );
    } catch (error) {
      console.log("CREATE ACTIVITY ERROR:", error);

      if (error instanceof ApiError && error.status === 401) {
        await clearToken();
        Alert.alert(
          "Session expired",
          "Please sign in again."
        );
        return;
      }

      Alert.alert(
        "Could not create hangout",
        error instanceof Error
          ? error.message
          : "Please try again."
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={
          Platform.OS === "ios" ? "padding" : undefined
        }
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* HEADER */}
          <View style={styles.header}>
            <View>
              <Text style={styles.eyebrow}>
                MAKE IT HAPPEN
              </Text>

              <Text style={styles.title}>
                Create Hangout
              </Text>

              <Text style={styles.subtitle}>
                Turn a free evening into a plan.
              </Text>
            </View>

            <View style={styles.sparkleCircle}>
              <Text style={styles.sparkle}>
                ✦
              </Text>
            </View>
          </View>

          {/* PLANNING MODE */}
          <TouchableOpacity
            style={[
              styles.planningToggle,
              isPlanning && styles.planningToggleActive,
            ]}
            onPress={() => setIsPlanning((value) => !value)}
            activeOpacity={0.85}
          >
            <View style={styles.planningTextWrap}>
              <Text style={styles.planningTitle}>
                Just an idea — no time yet
              </Text>

              <Text style={styles.planningSubtitle}>
                Create it now; decide the date and place together.
              </Text>
            </View>

            <View style={[styles.switch, isPlanning && styles.switchOn]}>
              <View style={[styles.knob, isPlanning && styles.knobOn]} />
            </View>
          </TouchableOpacity>

          {/* TITLE */}
          <View style={styles.section}>
            <Text style={styles.label}>
              WHAT'S THE PLAN?
            </Text>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Football at VIT"
              placeholderTextColor="#9A968F"
              style={styles.input}
              maxLength={80}
            />

            <Text style={styles.characterCount}>
              {title.length}/80
            </Text>
          </View>

          {/* ACTIVITY TYPE */}
          <View style={styles.section}>
            <Text style={styles.label}>
              {isPlanning
                ? "WHAT ARE YOU DOING? (OPTIONAL)"
                : "WHAT ARE YOU DOING?"}
            </Text>

            <View style={styles.typeGrid}>
              {ACTIVITY_PRESETS.map((type) => {
                const selected =
                  !customTypeMode &&
                  activityType === type.name;

                return (
                  <TouchableOpacity
                    key={type.name}
                    style={[
                      styles.typeCard,
                      selected &&
                        styles.selectedTypeCard,
                    ]}
                    onPress={() =>
                      selectPresetType(type.name)
                    }
                    activeOpacity={0.8}
                  >
                    <Text style={styles.typeEmoji}>
                      {type.emoji}
                    </Text>

                    <Text
                      style={[
                        styles.typeName,
                        selected &&
                          styles.selectedTypeName,
                      ]}
                    >
                      {type.name}
                    </Text>

                    {selected && (
                      <View style={styles.selectedCheck}>
                        <Text style={styles.checkText}>
                          ✓
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[
                styles.typeCard,
                styles.customTypeCard,
                customTypeMode && styles.selectedTypeCard,
              ]}
              onPress={selectCustomType}
              activeOpacity={0.8}
            >
              <Text style={styles.typeEmoji}>✨</Text>

              <Text
                style={[
                  styles.typeName,
                  customTypeMode && styles.selectedTypeName,
                ]}
              >
                Something else
              </Text>

              {customTypeMode && (
                <View style={styles.selectedCheck}>
                  <Text style={styles.checkText}>✓</Text>
                </View>
              )}
            </TouchableOpacity>

            {customTypeMode && (
              <View style={styles.customTypeRow}>
                <Text style={styles.customTypeEmoji}>
                  {emojiForActivity(customType)}
                </Text>

                <TextInput
                  value={customType}
                  onChangeText={setCustomType}
                  placeholder="e.g. Book club, pottery, karaoke night"
                  placeholderTextColor="#9A968F"
                  style={styles.customTypeInput}
                  maxLength={MAX_ACTIVITY_TYPE_LENGTH}
                  autoFocus
                  returnKeyType="done"
                />
              </View>
            )}

            <Text style={styles.helperText}>
              Pick a suggestion or make up your own — anything goes.
            </Text>
          </View>

          {/* DESCRIPTION */}
          <View style={styles.section}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>
                TELL PEOPLE A LITTLE MORE
              </Text>

              <Text style={styles.optional}>
                OPTIONAL
              </Text>
            </View>

            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="What are you planning? What's the vibe?"
              placeholderTextColor="#9A968F"
              style={[
                styles.input,
                styles.descriptionInput,
              ]}
              multiline
              textAlignVertical="top"
              maxLength={250}
            />

            <Text style={styles.characterCount}>
              {description.length}/250
            </Text>
          </View>

          {/* LOCATION */}
          <View style={styles.section}>
            <Text style={styles.label}>
              {isPlanning ? "WHERE? (OPTIONAL)" : "WHERE?"}
            </Text>

            <TouchableOpacity
              style={styles.inputWithIcon}
              onPress={() => setShowLocationPicker(true)}
              activeOpacity={0.8}
            >
              <View style={styles.fieldIcon}>
                <Text style={styles.fieldIconText}>
                  ⌖
                </Text>
              </View>

              <Text
                style={
                  location
                    ? styles.iconInput
                    : styles.iconPlaceholder
                }
                numberOfLines={1}
              >
                {location
                  ? location.name
                  : "Pick a spot on the map"}
              </Text>

              <Text style={styles.fieldChevron}>›</Text>
            </TouchableOpacity>

            <Text style={styles.helperText}>
              Tap to choose the exact location on the map.
            </Text>
          </View>

          {/* DATE / TIME */}
          <View style={styles.section}>
            <Text style={styles.label}>
              WHEN?
            </Text>

            {isPlanning ? (
              <View style={styles.planningNote}>
                <Text style={styles.planningNoteText}>
                  🗓️ No date yet — this hangout will show as
                  &quot;Planning stage&quot; while you decide.
                </Text>
              </View>
            ) : (
              <>
                <DateTimeField
                  value={startDate}
                  onChange={setStartDate}
                />

                <Text style={styles.helperText}>
                  Tap to pick a date and time from the calendar.
                </Text>
              </>
            )}
          </View>

          {/* MAX MEMBERS */}
          <View style={styles.section}>
            <Text style={styles.label}>
              HOW MANY PEOPLE?
            </Text>

            <View style={styles.memberSelector}>
              <TouchableOpacity
                style={styles.memberButton}
                onPress={() => {
                  const current =
                    parseInt(maxMembers, 10) || 8;

                  if (current > 2) {
                    setMaxMembers(
                      String(current - 1)
                    );
                  }
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.memberButtonText}>
                  −
                </Text>
              </TouchableOpacity>

              <View style={styles.memberValueContainer}>
                <Text style={styles.memberValue}>
                  {maxMembers}
                </Text>

                <Text style={styles.memberValueLabel}>
                  people
                </Text>
              </View>

              <TouchableOpacity
                style={styles.memberButton}
                onPress={() => {
                  const current =
                    parseInt(maxMembers, 10) || 8;

                  if (current < 50) {
                    setMaxMembers(
                      String(current + 1)
                    );
                  }
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.memberButtonText}>
                  +
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* PREVIEW */}
          <View style={styles.preview}>
            <View style={styles.previewHeader}>
              <Text style={styles.previewEyebrow}>
                YOUR HANGOUT
              </Text>

              <Text style={styles.previewBadge}>
                PREVIEW
              </Text>
            </View>

            <View style={styles.previewVisual}>
              <Text style={styles.previewEmoji}>
                {chosenType ? emojiForActivity(chosenType) : "✦"}
              </Text>
            </View>

            <Text
              style={styles.previewTitle}
              numberOfLines={2}
            >
              {title || "Your hangout name"}
            </Text>

            <Text style={styles.previewType}>
              {chosenType || "Choose an activity"}
            </Text>

            <View style={styles.previewInfoRow}>
              <Text style={styles.previewInfoIcon}>
                ⌖
              </Text>

              <Text
                style={styles.previewInfo}
                numberOfLines={1}
              >
                {location ? location.name : "Location"}
              </Text>
            </View>

            <View style={styles.previewInfoRow}>
              <Text style={styles.previewInfoIcon}>
                ◷
              </Text>

              <Text
                style={styles.previewInfo}
                numberOfLines={1}
              >
                {isPlanning
                  ? "Planning stage"
                  : startDate
                    ? formatDateTime(startDate)
                    : "Date & time"}
              </Text>
            </View>
          </View>

          {/* CREATE BUTTON */}
          <TouchableOpacity
            style={[
              styles.createButton,
              creating && styles.createButtonDisabled,
            ]}
            onPress={handleCreate}
            activeOpacity={0.85}
            disabled={creating}
          >
            <Text style={styles.createButtonText}>
              {creating ? "CREATING..." : "CREATE HANGOUT"}
            </Text>

            {!creating && (
              <Text style={styles.createArrow}>
                →
              </Text>
            )}
          </TouchableOpacity>

          <Text style={styles.bottomNote}>
            You can edit or manage your hangout later.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <MapPicker
        visible={showLocationPicker}
        initial={location ?? viewerLocation}
        title="Where is it?"
        confirmLabel="Set location"
        onCancel={() => setShowLocationPicker(false)}
        onConfirm={(picked) => {
          setShowLocationPicker(false);
          setLocation(picked);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F6F3",
  },

  keyboard: {
    flex: 1,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 40,
  },

  /* HEADER */

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 25,
  },

  eyebrow: {
    color: "#9A968F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.8,
  },

  title: {
    color: "#171717",
    fontSize: 29,
    lineHeight: 34,
    fontWeight: "900",
    marginTop: 4,
    letterSpacing: -0.7,
  },

  subtitle: {
    color: "#77736D",
    fontSize: 11,
    marginTop: 5,
  },

  sparkleCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E2DC",
    alignItems: "center",
    justifyContent: "center",
  },

  sparkle: {
    color: "#E85D68",
    fontSize: 25,
  },

  /* PLANNING MODE */

  planningToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5E2DC",
    paddingHorizontal: 15,
    paddingVertical: 14,
    marginBottom: 22,
  },

  planningToggleActive: {
    backgroundColor: "#FFF1F2",
    borderColor: "#E85D68",
  },

  planningTextWrap: {
    flex: 1,
  },

  planningTitle: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "800",
  },

  planningSubtitle: {
    color: "#8A867F",
    fontSize: 11,
    marginTop: 3,
    lineHeight: 15,
  },

  switch: {
    width: 46,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#E2DFD9",
    padding: 3,
    justifyContent: "center",
  },

  switchOn: {
    backgroundColor: "#E85D68",
  },

  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
  },

  knobOn: {
    alignSelf: "flex-end",
  },

  planningNote: {
    borderRadius: 13,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#F3C6CA",
    paddingHorizontal: 14,
    paddingVertical: 13,
  },

  planningNoteText: {
    color: "#B8434E",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
  },

  /* SECTIONS */

  section: {
    marginBottom: 22,
  },

  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  label: {
    color: "#8A867F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 8,
  },

  optional: {
    color: "#B0ACA5",
    fontSize: 8,
    fontWeight: "800",
    marginBottom: 8,
  },

  input: {
    height: 51,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    color: "#171717",
    paddingHorizontal: 14,
    fontSize: 13,
    fontWeight: "600",
  },

  characterCount: {
    color: "#B0ACA5",
    fontSize: 8,
    textAlign: "right",
    marginTop: 4,
  },

  descriptionInput: {
    height: 95,
    paddingTop: 13,
    paddingBottom: 13,
  },

  /* TYPES */

  typeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },

  typeCard: {
    width: "48.5%",
    height: 63,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E2DC",
    backgroundColor: "#FFFFFF",
    marginBottom: 9,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
  },

  selectedTypeCard: {
    backgroundColor: "#FFF1F2",
    borderColor: "#E85D68",
  },

  typeEmoji: {
    fontSize: 23,
    marginRight: 9,
  },

  typeName: {
    color: "#57534E",
    fontSize: 11,
    fontWeight: "800",
  },

  selectedTypeName: {
    color: "#E85D68",
  },

  selectedCheck: {
    marginLeft: "auto",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#E85D68",
    alignItems: "center",
    justifyContent: "center",
  },

  checkText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },

  customTypeCard: {
    width: "100%",
    marginTop: 0,
  },

  customTypeRow: {
    minHeight: 52,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E85D68",
    backgroundColor: "#FFF8F8",
    marginTop: 9,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  customTypeEmoji: {
    fontSize: 19,
    marginRight: 9,
  },

  customTypeInput: {
    flex: 1,
    height: "100%",
    color: "#171717",
    fontSize: 13,
    fontWeight: "600",
  },

  /* ICON INPUT */

  inputWithIcon: {
    height: 51,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
  },

  fieldIcon: {
    width: 39,
    alignItems: "center",
    justifyContent: "center",
  },

  fieldIconText: {
    color: "#E85D68",
    fontSize: 17,
  },

  iconInput: {
    flex: 1,
    height: "100%",
    color: "#171717",
    fontSize: 12,
    fontWeight: "600",
    paddingRight: 12,
  },

  iconPlaceholder: {
    flex: 1,
    color: "#9A968F",
    fontSize: 12,
    fontWeight: "600",
    paddingRight: 12,
  },

  fieldChevron: {
    color: "#B0ACA5",
    fontSize: 20,
    fontWeight: "700",
    marginRight: 4,
  },

  helperText: {
    color: "#B0ACA5",
    fontSize: 8,
    marginTop: 5,
  },

  /* MEMBERS */

  memberSelector: {
    height: 72,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 9,
  },

  memberButton: {
    width: 49,
    height: 49,
    borderRadius: 13,
    backgroundColor: "#F3F1ED",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    alignItems: "center",
    justifyContent: "center",
  },

  memberButtonText: {
    color: "#171717",
    fontSize: 25,
    fontWeight: "400",
  },

  memberValueContainer: {
    alignItems: "center",
  },

  memberValue: {
    color: "#171717",
    fontSize: 24,
    fontWeight: "900",
  },

  memberValueLabel: {
    color: "#B0ACA5",
    fontSize: 8,
    fontWeight: "800",
    marginTop: -2,
  },

  /* PREVIEW */

  preview: {
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E2DC",
    padding: 14,
    marginBottom: 15,
  },

  previewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 11,
  },

  previewEyebrow: {
    color: "#9A968F",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1.4,
  },

  previewBadge: {
    color: "#9A968F",
    fontSize: 7,
    fontWeight: "900",
    borderWidth: 1,
    borderColor: "#E5E2DC",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },

  previewVisual: {
    height: 110,
    borderRadius: 14,
    backgroundColor: "#F3F1ED",
    borderWidth: 1,
    borderColor: "#E5E2DC",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  previewEmoji: {
    fontSize: 53,
  },

  previewTitle: {
    color: "#171717",
    fontSize: 19,
    lineHeight: 23,
    fontWeight: "900",
    marginTop: 12,
  },

  previewType: {
    color: "#E85D68",
    fontSize: 9,
    fontWeight: "800",
    marginTop: 3,
  },

  previewInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },

  previewInfoIcon: {
    color: "#E85D68",
    fontSize: 13,
    width: 22,
  },

  previewInfo: {
    color: "#57534E",
    fontSize: 10,
    fontWeight: "600",
    flex: 1,
  },

  /* CREATE */

  createButton: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: "#171717",
    borderWidth: 1,
    borderColor: "#171717",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    width: "100%",
  },

  createButtonDisabled: {
    opacity: 0.6,
  },

  createButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.4,
  },

  createArrow: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900",
    marginLeft: 10,
  },

  bottomNote: {
    color: "#B0ACA5",
    fontSize: 8,
    textAlign: "center",
    marginTop: 9,
  },
});