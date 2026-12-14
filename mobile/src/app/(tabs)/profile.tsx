import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { useFocusEffect, useRouter } from "expo-router";

import AuthForm from "@/components/auth-form";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function ProfileScreen() {
  const router = useRouter();
  const {
    user,
    token,
    initializing,
    refreshUser,
    updateProfile,
    changePassword,
    signOut,
  } = useAuth();

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [reportSummary, setReportSummary] = useState<any>(null);
  const [loadingReports, setLoadingReports] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // Keep the editable fields in sync with the loaded profile.
  useEffect(() => {
    if (user) {
      setName(user.name);
      setBio(user.bio ?? "");
    }
  }, [user]);

  useFocusEffect(
    React.useCallback(() => {
      if (token) {
        refreshUser().catch(() => {
          // 401 is handled globally by the auth context.
        });
      }
    }, [token, refreshUser])
  );

  async function handleSaveProfile() {
    const trimmedName = name.trim();

    if (!trimmedName) {
      Alert.alert("Name required", "Please enter your name.");
      return;
    }

    try {
      setSavingProfile(true);
      await updateProfile({ name: trimmedName, bio: bio.trim() });
      Alert.alert("Saved", "Your profile has been updated.");
    } catch (err) {
      Alert.alert(
        "Could not save profile",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword() {
    if (!currentPassword || !newPassword) {
      Alert.alert(
        "Missing information",
        "Please enter your current and new password."
      );
      return;
    }

    if (newPassword.length < 6) {
      Alert.alert(
        "Password too short",
        "Your new password must be at least 6 characters."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert(
        "Passwords do not match",
        "Please re-enter your new password."
      );
      return;
    }

    try {
      setSavingPassword(true);
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      Alert.alert("Password changed", "Your password has been updated.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        Alert.alert("Session expired", "Please sign in again.");
        return;
      }

      Alert.alert(
        "Could not change password",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setSavingPassword(false);
    }
  }

  const loadMyReports = useCallback(async () => {
    if (!token) return;
    try {
      setLoadingReports(true);
      const data = await apiFetch<any>("/reports/mine", { token });
      setReportSummary(data);
    } catch {
      // ignore
    } finally {
      setLoadingReports(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) void loadMyReports();
  }, [token, loadMyReports]);

  function handleSignOut() {
    Alert.alert("Sign out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          await signOut();
          router.replace("/");
        },
      },
    ]);
  }

  if (initializing) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#171717" />
          <Text style={styles.loadingText}>Loading your account...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Signed out: show the shared auth form so accounts can be managed here too.
  if (!token || !user) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <KeyboardAvoidingView
          style={styles.authKeyboard}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <AuthForm />
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const initial = user.name.trim().charAt(0).toUpperCase() || "H";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* HEADER */}
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.name}>{user.name}</Text>
          <Text style={styles.email}>{user.email}</Text>
        </View>

        {user.account_status && user.account_status !== "active" ? (
          <View style={styles.restrictedBanner}>
            <Text style={styles.restrictedTitle}>
              Account {String(user.account_status).toUpperCase()}
            </Text>
            <Text style={styles.helperText}>
              {user.suspension_reason ||
                "This account is restricted after safety reports. You can still read your reports here."}
            </Text>
          </View>
        ) : null}

        {user.requires_age_consent ? (
          <TouchableOpacity
            style={styles.consentButton}
            onPress={() =>
              router.push({
                pathname: "/email-otp",
                params: { email: user.email, name: user.name, mode: "verify" },
              } as never)
            }
          >
            <Text style={styles.consentButtonText}>
              Confirm you are 18+ and accept the Safety Rules
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* PROFILE */}
        <Text style={styles.sectionTitle}>Profile</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor="#9A968F"
            autoCapitalize="words"
          />

          <Text style={styles.label}>Email</Text>
          <View style={styles.readonlyField}>
            <Text style={styles.readonlyText}>{user.email}</Text>
          </View>

          <Text style={styles.label}>Bio</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={bio}
            onChangeText={setBio}
            placeholder="Tell people a little about yourself"
            placeholderTextColor="#9A968F"
            multiline
            maxLength={500}
          />

          <TouchableOpacity
            style={[styles.primaryButton, savingProfile && styles.disabled]}
            onPress={handleSaveProfile}
            disabled={savingProfile}
            activeOpacity={0.85}
          >
            {savingProfile ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Save Profile</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* PASSWORD */}
        <Text style={styles.sectionTitle}>Change Password</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Current password</Text>
          <TextInput
            style={styles.input}
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Current password"
            placeholderTextColor="#9A968F"
            secureTextEntry
            autoCapitalize="none"
          />

          <Text style={styles.label}>New password</Text>
          <TextInput
            style={styles.input}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="At least 6 characters"
            placeholderTextColor="#9A968F"
            secureTextEntry
            autoCapitalize="none"
          />

          <Text style={styles.label}>Confirm new password</Text>
          <TextInput
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Re-enter new password"
            placeholderTextColor="#9A968F"
            secureTextEntry
            autoCapitalize="none"
          />

          <TouchableOpacity
            style={[styles.primaryButton, savingPassword && styles.disabled]}
            onPress={handleChangePassword}
            disabled={savingPassword}
            activeOpacity={0.85}
          >
            {savingPassword ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Update Password</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* SAFETY & REPORTS */}
        <Text style={styles.sectionTitle}>Safety & Reports</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Meet safely</Text>
          <Text style={styles.helperText}>Adults (18+) only. Meet in public places. Do not enter anyone's private home/residence and do not invite strangers to yours. Private-premises hangouts are not allowed.</Text>
          {loadingReports ? <ActivityIndicator color="#1F6F78" /> : null}
          {reportSummary ? (
            <View style={{ marginTop: 10 }}>
              <Text style={[styles.label, { color: reportSummary.account_status === "active" ? "#027A48" : "#D92D20" }]}>
                {String(reportSummary.account_status || "active").toUpperCase()} • {reportSummary.report_count || 0} report(s)
              </Text>
              {reportSummary.suspension_reason ? <Text style={styles.helperText}>{reportSummary.suspension_reason}</Text> : null}
              <Text style={styles.helperText}>3 reports may suspend an account. 5 reports may ban it. Reports are reviewed for safety.</Text>
              {(reportSummary.reports || []).slice(0,5).map((r:any) => (
                <View key={r.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#EAECF0" }}>
                  <Text style={{ color: "#101828", fontWeight: "600" }}>{r.reason_label || r.reason}</Text>
                  {r.details ? <Text style={styles.helperText}>{r.details}</Text> : null}
                  {r.activity_title ? <Text style={styles.helperText}>Hangout: {r.activity_title}</Text> : null}
                </View>
              ))}
              {!reportSummary.reports?.length ? <Text style={styles.helperText}>No reports on your account.</Text> : null}
            </View>
          ) : null}
        </View>

        {/* SIGN OUT */}
        <TouchableOpacity
          style={styles.signOutButton}
          onPress={handleSignOut}
          activeOpacity={0.85}
        >
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={styles.version}>Chillout</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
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

  authKeyboard: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 22,
  },

  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },

  header: {
    alignItems: "center",
    marginBottom: 10,
  },

  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },

  avatarText: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "900",
  },

  name: {
    color: "#171717",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: -0.5,
  },

  email: {
    color: "#77736D",
    fontSize: 13,
    marginTop: 4,
  },

  sectionTitle: {
    color: "#171717",
    fontSize: 17,
    fontWeight: "800",
    marginTop: 24,
    marginBottom: 10,
  },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 18,
  },

  label: {
    color: "#77736D",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 7,
    marginTop: 12,
  },

  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
    borderRadius: 14,
    color: "#171717",
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 14,
  },

  multiline: {
    minHeight: 84,
    textAlignVertical: "top",
  },

  readonlyField: {
    backgroundColor: "#F2F1EE",
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 14,
  },

  readonlyText: {
    color: "#8B8781",
    fontSize: 14,
  },

  primaryButton: {
    backgroundColor: "#171717",
    borderRadius: 15,
    minHeight: 50,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 18,
  },

  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },

  disabled: {
    opacity: 0.55,
  },

  signOutButton: {
    marginTop: 26,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#D8B6B9",
    backgroundColor: "#FBEEEF",
    minHeight: 50,
    justifyContent: "center",
    alignItems: "center",
  },

  signOutText: {
    color: "#B34E5A",
    fontSize: 15,
    fontWeight: "800",
  },

  version: {
    color: "#B5B1AB",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    textAlign: "center",
    marginTop: 22,
  },
  helperText: {
    color: "#667085",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  restrictedBanner: {
    backgroundColor: "#FEF3F2",
    borderWidth: 1,
    borderColor: "#FECDCA",
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  restrictedTitle: {
    color: "#B42318",
    fontWeight: "800",
    fontSize: 14,
  },
  consentButton: {
    backgroundColor: "#FFF8F1",
    borderWidth: 1,
    borderColor: "#FEDF89",
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  consentButtonText: {
    color: "#B54708",
    fontWeight: "700",
    fontSize: 13,
  },
});
