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

import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

function errorMessage(err: unknown) {
  if (err instanceof ApiError) return err.message;
  return err instanceof Error ? err.message : "Please try again.";
}

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default function EmailOtpScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; name?: string; dob?: string; terms?: string; mode?: string; dev_code?: string }>();
  const { requestLoginCode, signInWithOtp } = useAuth();

  const [email, setEmail] = useState(firstParam(params.email));
  const [name, setName] = useState(firstParam(params.name));
  const [dob, setDob] = useState(firstParam(params.dob));
  const [termsAccepted, setTermsAccepted] = useState(firstParam(params.terms) === "1");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"request" | "verify">(firstParam(params.mode) === "verify" ? "verify" : "request");
  const [message, setMessage] = useState(
    firstParam(params.dev_code)
      ? `Local verification code: ${firstParam(params.dev_code)}`
      : ""
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function requestCode() {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) { setError("Please enter your email address."); return; }
    if (!/^[^\s@]+@gmail\.com$|^[^\s@]+@googlemail\.com$/i.test(trimmedEmail)) {
      setError("Use a real Gmail address (example@gmail.com) so we can verify your account.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob.trim())) { setError("Enter your date of birth as YYYY-MM-DD. You must be 18+."); return; }
    if (!termsAccepted) { setError("Please confirm you are 18+ and accept the Terms & Safety Rules."); return; }

    try {
      setLoading(true); setError(""); setMessage("");
      const result = await requestLoginCode(trimmedEmail, name.trim() || undefined, dob.trim(), true);
      setStep("verify");
      setMessage(result.dev_code ? `${result.message} Local code: ${result.dev_code}` : result.message);
    } catch (err) { setError(errorMessage(err)); } finally { setLoading(false); }
  }

  async function verifyCode() {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedCode = code.trim();
    if (!trimmedEmail || !trimmedCode) { setError("Enter your email and the 6-digit code."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob.trim())) { setError("Enter your date of birth as YYYY-MM-DD."); return; }
    if (!termsAccepted) { setError("Please confirm you are 18+ and accept the Terms & Safety Rules."); return; }
    try {
      setLoading(true); setError(""); setMessage("");
      await signInWithOtp(trimmedEmail, trimmedCode, dob.trim(), true);
      router.replace("/(tabs)");
    } catch (err) { setError(errorMessage(err)); } finally { setLoading(false); }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backButtonText}>? Back</Text>
          </TouchableOpacity>

          <Text style={styles.eyebrow}>EMAIL VERIFICATION</Text>
          <Text style={styles.title}>Verify your real email</Text>
          <Text style={styles.subtitle}>
            We send a 6-digit code to confirm you own the email. New accounts must be 18+ and use a real Gmail address.
          </Text>

          <View style={styles.card}>
            <TextInput style={styles.input} placeholder="Gmail address" placeholderTextColor="#9AA4B2" value={email}
              onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoCorrect={false} />
            <TextInput style={styles.input} placeholder="Your name (for new accounts)" placeholderTextColor="#9AA4B2"
              value={name} onChangeText={setName} autoCapitalize="words" />
            <TextInput style={styles.input} placeholder="Date of birth (YYYY-MM-DD)" placeholderTextColor="#9AA4B2"
              value={dob} onChangeText={setDob} autoCapitalize="none" />

            <TouchableOpacity style={styles.termsRow} onPress={() => setTermsAccepted((v) => !v)}>
              <View style={[styles.checkbox, termsAccepted && styles.checkboxChecked]}>
                <Text style={styles.checkboxMark}>{termsAccepted ? "?" : ""}</Text>
              </View>
              <Text style={styles.termsText}>I am 18+ and I agree to the Terms, Safety Rules, and Community Guidelines.</Text>
            </TouchableOpacity>

            <View style={styles.disclaimerBox}>
              <Text style={styles.disclaimerTitle}>Safety disclaimer</Text>
              <Text style={styles.disclaimerText}>
                Adults (18+) only. Meet in public places. Do not enter anyone's private home/residence and do not invite strangers into yours. Private-premises hangouts are not allowed. You are responsible for your own safety; Chillout does not run background checks. Report unsafe users. In emergencies contact local emergency services.
              </Text>
            </View>

            {step === "verify" ? (
              <TextInput style={styles.input} placeholder="6-digit code" placeholderTextColor="#9AA4B2" value={code}
                onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            {message ? <Text style={styles.messageText}>{message}</Text> : null}

            <TouchableOpacity style={styles.primaryButton} onPress={step === "request" ? requestCode : verifyCode} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>{step === "request" ? "Send verification code" : "Verify and sign in"}</Text>}
            </TouchableOpacity>

            {step === "verify" ? (
              <TouchableOpacity style={styles.secondaryButton} onPress={requestCode} disabled={loading}>
                <Text style={styles.secondaryButtonText}>Send a new code</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7F4EF" },
  flex: { flex: 1 },
  content: { padding: 24, paddingBottom: 40 },
  backButton: { alignSelf: "flex-start", marginBottom: 20 },
  backButtonText: { color: "#1F6F78", fontSize: 16, fontWeight: "600" },
  eyebrow: { color: "#1F6F78", fontSize: 13, fontWeight: "700", letterSpacing: 1.2, marginBottom: 10 },
  title: { color: "#101828", fontSize: 32, fontWeight: "800", marginBottom: 10 },
  subtitle: { color: "#667085", fontSize: 15, lineHeight: 22, marginBottom: 24 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 20, borderWidth: 1, borderColor: "#E6E8EC" },
  input: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#DCE3EA", borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: "#101828", marginBottom: 12 },
  termsRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 12, gap: 10 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: "#98A2B3", alignItems: "center", justifyContent: "center", marginTop: 2, backgroundColor: "#fff" },
  checkboxChecked: { backgroundColor: "#1F6F78", borderColor: "#1F6F78" },
  checkboxMark: { color: "#fff", fontWeight: "800", fontSize: 13 },
  termsText: { flex: 1, color: "#475467", fontSize: 13, lineHeight: 19 },
  disclaimerBox: { backgroundColor: "#FFF8F1", borderWidth: 1, borderColor: "#FEDF89", borderRadius: 14, padding: 12, marginBottom: 12 },
  disclaimerTitle: { color: "#B54708", fontWeight: "800", fontSize: 13, marginBottom: 6 },
  disclaimerText: { color: "#7A2E0E", fontSize: 12, lineHeight: 18 },
  errorText: { color: "#D92D20", fontSize: 14, lineHeight: 20, marginBottom: 12 },
  messageText: { color: "#475467", fontSize: 14, lineHeight: 20, marginBottom: 12 },
  primaryButton: { backgroundColor: "#1F6F78", borderRadius: 14, paddingVertical: 15, alignItems: "center", marginTop: 4 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  secondaryButton: { alignItems: "center", paddingVertical: 14 },
  secondaryButtonText: { color: "#1F6F78", fontSize: 15, fontWeight: "600" },
});
