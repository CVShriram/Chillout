import React, { useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError, apiFetch } from "@/lib/api";
import type { Community } from "@/lib/hangout-types";

export default function NewCommunityScreen() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function handleCreate() {
    if (!name.trim()) {
      setError("Give your community a name.");
      return;
    }

    setError("");
    setCreating(true);

    try {
      const data = await apiFetch<{ community: Community }>("/communities", {
        method: "POST",
        body: {
          name: name.trim(),
          description: description.trim() || null,
          city: city.trim() || null,
        },
      });

      router.replace({
        pathname: "/community/[id]",
        params: { id: String(data.community.id) },
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create the community."
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity
          style={styles.back}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>

        <Text style={styles.eyebrow}>START SOMETHING</Text>
        <Text style={styles.title}>New community</Text>
        <Text style={styles.subtitle}>
          Bring people together around what you love.
        </Text>

        <View style={styles.section}>
          <Text style={styles.label}>NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Chennai Run Club"
            placeholderTextColor="#9A968F"
            style={styles.input}
            maxLength={120}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>CITY</Text>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="e.g. Chennai"
            placeholderTextColor="#9A968F"
            style={styles.input}
            maxLength={120}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>ABOUT</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="What is this community about?"
            placeholderTextColor="#9A968F"
            style={[styles.input, styles.textArea]}
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
        </View>

        {error !== "" && <Text style={styles.error}>{error}</Text>}

        <TouchableOpacity
          style={[styles.createButton, creating && styles.createButtonBusy]}
          onPress={handleCreate}
          activeOpacity={0.85}
          disabled={creating}
        >
          {creating ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.createButtonText}>CREATE COMMUNITY</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7F6F3" },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 40 },
  back: { alignSelf: "flex-start", paddingVertical: 6, marginBottom: 8 },
  backText: { color: "#57534E", fontSize: 15, fontWeight: "700" },
  eyebrow: { color: "#9A968F", fontSize: 9, fontWeight: "900", letterSpacing: 1.8 },
  title: {
    color: "#171717",
    fontSize: 28,
    fontWeight: "900",
    marginTop: 4,
    letterSpacing: -0.7,
  },
  subtitle: { color: "#77736D", fontSize: 11, marginTop: 5, marginBottom: 22 },
  section: { marginBottom: 20 },
  label: {
    color: "#8A867F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  input: {
    minHeight: 51,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    color: "#171717",
    paddingHorizontal: 14,
    fontSize: 13,
    fontWeight: "600",
  },
  textArea: { minHeight: 100, paddingTop: 12 },
  error: {
    color: "#C94E5B",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 12,
  },
  createButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },
  createButtonBusy: { opacity: 0.6 },
  createButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
});
