import React, { useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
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

export default function CreateScreen() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [activityType, setActivityType] = useState("");
  const [locationName, setLocationName] = useState("");
  const [startTime, setStartTime] = useState("");
  const [maxMembers, setMaxMembers] = useState("8");

  const router = useRouter();
  const [creating, setCreating] = useState(false);

  function convertStartTimeToISO(value: string) {
    const trimmed = value.trim();

    // Accept a normal ISO datetime directly.
    const directDate = new Date(trimmed);
    if (!Number.isNaN(directDate.getTime()) && trimmed.includes("-")) {
      return directDate.toISOString();
    }

    // Accept formats such as:
    // "18 Sep, 6:00 PM"
    // "18 Sep 6:00 PM"
    const match = trimmed.match(
      /^(\\d{1,2})\\s+([A-Za-z]{3,9})[ ,]+(\\d{1,2}):(\\d{2})\\s*(AM|PM)$/i
    );

    if (!match) {
      return null;
    }

    const day = Number(match[1]);
    const monthName = match[2].toLowerCase();
    let hour = Number(match[3]);
    const minute = Number(match[4]);
    const meridiem = match[5].toUpperCase();

    const months = [
      "jan",
      "feb",
      "mar",
      "apr",
      "may",
      "jun",
      "jul",
      "aug",
      "sep",
      "oct",
      "nov",
      "dec",
    ];

    const monthIndex = months.findIndex((month) =>
      monthName.startsWith(month)
    );

    if (monthIndex === -1 || day < 1 || day > 31 || minute > 59) {
      return null;
    }

    if (meridiem === "PM" && hour !== 12) {
      hour += 12;
    }

    if (meridiem === "AM" && hour === 12) {
      hour = 0;
    }

    const now = new Date();
    const parsed = new Date(
      now.getFullYear(),
      monthIndex,
      day,
      hour,
      minute,
      0,
      0
    );

    if (Number.isNaN(parsed.getTime())) {
      return null;
    }

    return parsed.toISOString();
  }

  async function handleCreate() {
    if (!title.trim()) {
      Alert.alert(
        "Missing title",
        "Give your hangout a name first."
      );
      return;
    }

    if (!activityType) {
      Alert.alert(
        "Choose an activity",
        "Select what kind of hangout you're creating."
      );
      return;
    }

    if (!locationName.trim()) {
      Alert.alert(
        "Missing location",
        "Tell people where the hangout is."
      );
      return;
    }

    if (!startTime.trim()) {
      Alert.alert(
        "Missing time",
        "Add when the hangout starts."
      );
      return;
    }

    const startTimeISO = convertStartTimeToISO(startTime);

    if (!startTimeISO) {
      Alert.alert(
        "Invalid date & time",
        "Use a format like: 18 Sep, 6:00 PM"
      );
      return;
    }

    const token = await AsyncStorage.getItem(
      "hangout_access_token"
    );

    if (!token) {
      Alert.alert(
        "Sign in required",
        "Please sign in before creating a hangout."
      );
      return;
    }

    try {
      setCreating(true);

      const response = await fetch(
        "http://172.20.10.2:8000/activities/",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim()
              ? description.trim()
              : null,
            activity_type: activityType,
            location_name: locationName.trim(),
            start_time: startTimeISO,
            max_members: Number(maxMembers),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401) {
          await AsyncStorage.removeItem(
            "hangout_access_token"
          );

          Alert.alert(
            "Session expired",
            "Please sign in again."
          );
          return;
        }

        throw new Error(
          data.detail || "Could not create the hangout."
        );
      }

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

          {/* TITLE */}
          <View style={styles.section}>
            <Text style={styles.label}>
              WHAT'S THE PLAN?
            </Text>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Football at VIT"
              placeholderTextColor="#80685A"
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
              WHAT ARE YOU DOING?
            </Text>

            <View style={styles.typeGrid}>
              {ACTIVITY_TYPES.map((type) => {
                const selected =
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
                      setActivityType(type.name)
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
              placeholderTextColor="#80685A"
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
              WHERE?
            </Text>

            <View style={styles.inputWithIcon}>
              <View style={styles.fieldIcon}>
                <Text style={styles.fieldIconText}>
                  ⌖
                </Text>
              </View>

              <TextInput
                value={locationName}
                onChangeText={setLocationName}
                placeholder="e.g. VIT Chennai"
                placeholderTextColor="#80685A"
                style={styles.iconInput}
              />
            </View>
          </View>

          {/* DATE / TIME */}
          <View style={styles.section}>
            <Text style={styles.label}>
              WHEN?
            </Text>

            <View style={styles.inputWithIcon}>
              <View style={styles.fieldIcon}>
                <Text style={styles.fieldIconText}>
                  ◷
                </Text>
              </View>

              <TextInput
                value={startTime}
                onChangeText={setStartTime}
                placeholder="e.g. 18 Sep, 6:00 PM"
                placeholderTextColor="#80685A"
                style={styles.iconInput}
              />
            </View>

            <Text style={styles.helperText}>
              We'll add a proper date & time picker later.
            </Text>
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
                {activityType
                  ? ACTIVITY_TYPES.find(
                      (item) =>
                        item.name === activityType
                    )?.emoji
                  : "✦"}
              </Text>
            </View>

            <Text
              style={styles.previewTitle}
              numberOfLines={2}
            >
              {title || "Your hangout name"}
            </Text>

            <Text style={styles.previewType}>
              {activityType || "Choose an activity"}
            </Text>

            <View style={styles.previewInfoRow}>
              <Text style={styles.previewInfoIcon}>
                ⌖
              </Text>

              <Text
                style={styles.previewInfo}
                numberOfLines={1}
              >
                {locationName || "Location"}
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
                {startTime || "Date & time"}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#2B1810",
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
    color: "#A47C4C",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.8,
  },

  title: {
    color: "#FFF1E4",
    fontSize: 29,
    lineHeight: 34,
    fontWeight: "900",
    marginTop: 4,
    letterSpacing: -0.7,
  },

  subtitle: {
    color: "#A98C7C",
    fontSize: 11,
    marginTop: 5,
  },

  sparkleCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#3A2117",
    borderWidth: 1,
    borderColor: "#74503A",
    alignItems: "center",
    justifyContent: "center",
  },

  sparkle: {
    color: "#E8B84A",
    fontSize: 25,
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
    color: "#C39B5B",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 8,
  },

  optional: {
    color: "#6F5548",
    fontSize: 8,
    fontWeight: "800",
    marginBottom: 8,
  },

  input: {
    height: 51,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#674433",
    backgroundColor: "#351E16",
    color: "#F6E5D7",
    paddingHorizontal: 14,
    fontSize: 13,
    fontWeight: "600",
  },

  characterCount: {
    color: "#624B40",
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
    borderColor: "#60402F",
    backgroundColor: "#351E16",
    marginBottom: 9,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
  },

  selectedTypeCard: {
    backgroundColor: "#49301A",
    borderColor: "#E8B84A",
  },

  typeEmoji: {
    fontSize: 23,
    marginRight: 9,
  },

  typeName: {
    color: "#C8AE9F",
    fontSize: 11,
    fontWeight: "800",
  },

  selectedTypeName: {
    color: "#F0CE7A",
  },

  selectedCheck: {
    marginLeft: "auto",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#E8B84A",
    alignItems: "center",
    justifyContent: "center",
  },

  checkText: {
    color: "#2B1810",
    fontSize: 11,
    fontWeight: "900",
  },

  /* ICON INPUT */

  inputWithIcon: {
    height: 51,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#674433",
    backgroundColor: "#351E16",
    flexDirection: "row",
    alignItems: "center",
  },

  fieldIcon: {
    width: 39,
    alignItems: "center",
    justifyContent: "center",
  },

  fieldIconText: {
    color: "#D6A953",
    fontSize: 17,
  },

  iconInput: {
    flex: 1,
    height: "100%",
    color: "#F6E5D7",
    fontSize: 12,
    fontWeight: "600",
    paddingRight: 12,
  },

  helperText: {
    color: "#6F5548",
    fontSize: 8,
    marginTop: 5,
  },

  /* MEMBERS */

  memberSelector: {
    height: 72,
    borderRadius: 16,
    backgroundColor: "#351E16",
    borderWidth: 1,
    borderColor: "#674433",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 9,
  },

  memberButton: {
    width: 49,
    height: 49,
    borderRadius: 13,
    backgroundColor: "#422619",
    borderWidth: 1,
    borderColor: "#704A35",
    alignItems: "center",
    justifyContent: "center",
  },

  memberButtonText: {
    color: "#E8B84A",
    fontSize: 25,
    fontWeight: "400",
  },

  memberValueContainer: {
    alignItems: "center",
  },

  memberValue: {
    color: "#F7E7DA",
    fontSize: 24,
    fontWeight: "900",
  },

  memberValueLabel: {
    color: "#82685A",
    fontSize: 8,
    fontWeight: "800",
    marginTop: -2,
  },

  /* PREVIEW */

  preview: {
    borderRadius: 19,
    backgroundColor: "#392117",
    borderWidth: 1,
    borderColor: "#704C36",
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
    color: "#A47C4C",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1.4,
  },

  previewBadge: {
    color: "#7C6253",
    fontSize: 7,
    fontWeight: "900",
    borderWidth: 1,
    borderColor: "#60402F",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },

  previewVisual: {
    height: 110,
    borderRadius: 14,
    backgroundColor: "#513020",
    borderWidth: 1,
    borderColor: "#745038",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  previewEmoji: {
    fontSize: 53,
  },

  previewTitle: {
    color: "#F6E5D7",
    fontSize: 19,
    lineHeight: 23,
    fontWeight: "900",
    marginTop: 12,
  },

  previewType: {
    color: "#C69D55",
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
    color: "#D6A953",
    fontSize: 13,
    width: 22,
  },

  previewInfo: {
    color: "#AA8C7D",
    fontSize: 10,
    fontWeight: "600",
    flex: 1,
  },

  /* CREATE */

  createButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: "#E8B84A",
    borderWidth: 1,
    borderColor: "#F0CE78",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },

  createButtonDisabled: {
    opacity: 0.6,
  },

  createButtonText: {
    color: "#2B1810",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.4,
  },

  createArrow: {
    color: "#2B1810",
    fontSize: 20,
    fontWeight: "900",
    marginLeft: 10,
  },

  bottomNote: {
    color: "#634B3F",
    fontSize: 8,
    textAlign: "center",
    marginTop: 9,
  },
});