import React, { useState } from "react";
import {
  ActivityIndicator,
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
import { useLocalSearchParams, useRouter } from "expo-router";

import { apiFetch, ApiError } from "@/lib/api";

type ResetResponse = { message: string; dev_code?: string };

function errorMessage(err: unknown) {
  if (err instanceof ApiError) {
    return err.message;
  }

  return err instanceof Error ? err.message : "Please try again.";
}

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();

  const [email, setEmail] = useState(
    Array.isArray(params.email) ? params.email[0] ?? "" : params.email ?? ""
  );
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"request" | "reset">("request");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function requestCode() {
    const trimmed = email.trim();

    if (!trimmed.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const result = await apiFetch<ResetResponse>("/auth/forgot-password", {
        method: "POST",
        auth: false,
        body: { email: trimmed },
      });

      setEmail(trimmed);
      setStep("reset");

      if (result.dev_code) {
        setCode(result.dev_code);
        setMessage(`Development code: ${result.dev_code}`);
      } else {
        setMessage(result.message);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function resetPassword() {
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the six-digit code from your email.");
      return;
    }

    if (password.length < 6) {
      setError("Use at least 6 characters for your new password.");
      return;
    }

    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const result = await apiFetch<{ message: string }>("/auth/reset-password", {
        method: "POST",
        auth: false,
        body: {
          email: email.trim(),
          code,
          new_password: password,
        },
      });

      setMessage(result.message);
      setPassword("");
      setConfirmPassword("");
      setTimeout(() => router.back(), 900);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <TouchableOpacity onPress={() => router.back()} activeOpacity={0.7}>
            <Text style={styles.back}>‹ Back</Text>
          </TouchableOpacity>

          <View style={styles.card}>
            <Text style={styles.logo}>CHILLOUT</Text>
            <Text style={styles.title}>Reset password</Text>
            <Text style={styles.subtitle}>
              {step === "request"
                ? "We'll email you a six-digit code that expires in 15 minutes."
                : "Enter the code we sent and choose a new password."}
            </Text>

            <Text style={styles.label}>EMAIL</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor="#9A968F"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
            />

            {step === "reset" ? (
              <>
                <Text style={styles.label}>RESET CODE</Text>
                <TextInput
                  style={styles.input}
                  placeholder="123456"
                  placeholderTextColor="#9A968F"
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/\D/g, ""))}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!loading}
                />

                <Text style={styles.label}>NEW PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  placeholder="At least 6 characters"
                  placeholderTextColor="#9A968F"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!loading}
                />

                <Text style={styles.label}>CONFIRM PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Repeat new password"
                  placeholderTextColor="#9A968F"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  editable={!loading}
                />
              </>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}
            {message ? <Text style={styles.success}>{message}</Text> : null}

            <TouchableOpacity
              style={styles.button}
              onPress={step === "request" ? requestCode : resetPassword}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>
                  {step === "request" ? "Send reset code" : "Change password"}
                </Text>
              )}
            </TouchableOpacity>

            {step === "reset" ? (
              <TouchableOpacity
                onPress={() => {
                  setStep("request");
                  setCode("");
                  setMessage("");
                  setError("");
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.link}>Use a different email</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F5F3EF" },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  back: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    padding: 24,
  },
  logo: {
    color: "#171717",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: 3,
    textAlign: "center",
  },
  title: {
    color: "#171717",
    fontSize: 25,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 14,
  },
  subtitle: {
    color: "#6D6A66",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
    marginBottom: 22,
  },
  label: {
    color: "#8A867F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: "#E3E0DB",
    borderRadius: 14,
    color: "#171717",
    fontSize: 14,
    paddingHorizontal: 15,
    paddingVertical: 14,
    marginBottom: 14,
  },
  error: {
    color: "#B34E5A",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 8,
  },
  success: {
    color: "#2F7D5B",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 8,
  },
  button: {
    backgroundColor: "#E85D68",
    borderRadius: 15,
    minHeight: 50,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
  buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  link: {
    color: "#57534E",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 15,
    textDecorationLine: "underline",
  },
});
