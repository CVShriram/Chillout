import React, { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";

import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

type Props = {
  onSuccess?: () => void;
};

export default function AuthForm({ onSuccess }: Props) {
  const router = useRouter();
  const { signIn, signUp } = useAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dob, setDob] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isRegister = mode === "register";

  function isValidDob(value: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
  }

  async function submit() {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();
    const trimmedDob = dob.trim();

    if (!trimmedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (isRegister) {
      if (!trimmedName) {
        setError("Please enter your name.");
        return;
      }
      if (!isValidDob(trimmedDob)) {
        setError("Enter your date of birth as YYYY-MM-DD. You must be 18+.");
        return;
      }
      if (!termsAccepted) {
        setError("You must confirm you are 18+ and accept the Terms & Safety Rules.");
        return;
      }
    }

    try {
      setLoading(true);
      setError("");
      setNotice("");

      if (isRegister) {
        const result = await signUp(trimmedName, trimmedEmail, password, trimmedDob, true);
        setNotice(result.message || "Account created. Check your email for the verification code.");
        router.push({
          pathname: "/email-otp",
          params: { email: trimmedEmail, name: trimmedName, dob: trimmedDob, terms: "1", mode: "verify" },
        } as never);
        return;
      }

      await signIn(trimmedEmail, password);
      onSuccess?.();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Could not sign in. Please try again.";
      setError(msg);
      // If password login blocked because email not verified, send them to OTP flow.
      if (!isRegister && /verify your email/i.test(msg)) {
        router.push({ pathname: "/email-otp", params: { email: trimmedEmail } } as never);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggleButton, !isRegister && styles.toggleButtonActive]}
          onPress={() => { setMode("login"); setError(""); setNotice(""); }}
        >
          <Text style={[styles.toggleText, !isRegister && styles.toggleTextActive]}>Login</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleButton, isRegister && styles.toggleButtonActive]}
          onPress={() => { setMode("register"); setError(""); setNotice(""); }}
        >
          <Text style={[styles.toggleText, isRegister && styles.toggleTextActive]}>Sign up</Text>
        </TouchableOpacity>
      </View>

      {isRegister ? (
        <TextInput
          style={styles.input}
          placeholder="Your name"
          placeholderTextColor="#9AA4B2"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
      ) : null}

      <TextInput
        style={styles.input}
        placeholder="Email (Gmail for new accounts)"
        placeholderTextColor="#9AA4B2"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#9AA4B2"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      {isRegister ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="Date of birth (YYYY-MM-DD)"
            placeholderTextColor="#9AA4B2"
            value={dob}
            onChangeText={setDob}
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.termsRow} onPress={() => setTermsAccepted((v) => !v)}>
            <View style={[styles.checkbox, termsAccepted && styles.checkboxChecked]}>
              <Text style={styles.checkboxMark}>{termsAccepted ? "?" : ""}</Text>
            </View>
            <Text style={styles.termsText}>
              I am 18+ and I agree to the Terms, Safety Rules, and Community Guidelines.
            </Text>
          </TouchableOpacity>

          <View style={styles.disclaimerBox}>
            <Text style={styles.disclaimerTitle}>Safety & legal disclaimer</Text>
            <Text style={styles.disclaimerText}>
              Chillout is for adults (18+) only. Meet in public places, tell someone you trust, and use your own judgment.{"\n"}
              ? Do not enter anyone's private home/residence and do not invite strangers into yours.{"\n"}
              ? Hangouts at private premises are not allowed.{"\n"}
              ? You are responsible for your interactions and safety. Chillout does not conduct background checks.{"\n"}
              ? Harassment, scams, threats, sexual misconduct, and fake profiles may be reported and can lead to suspension or ban.{"\n"}
              ? In an emergency, contact local emergency services immediately.
            </Text>
          </View>
        </>
      ) : null}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}

      <TouchableOpacity style={styles.submitButton} onPress={submit} disabled={loading}>
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>{isRegister ? "Create account & verify email" : "Login"}</Text>}
      </TouchableOpacity>

      {!isRegister ? (
        <TouchableOpacity style={styles.linkButton} onPress={() => router.push("/forgot-password" as never)}>
          <Text style={styles.linkText}>Forgot password?</Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={styles.linkButton}
        onPress={() =>
          router.push({
            pathname: "/email-otp",
            params: {
              ...(email.trim() ? { email: email.trim().toLowerCase() } : {}),
              ...(name.trim() ? { name: name.trim() } : {}),
              ...(dob.trim() ? { dob: dob.trim() } : {}),
              ...(termsAccepted ? { terms: "1" } : {}),
            },
          } as never)
        }
      >
        <Text style={styles.linkText}>Email me a sign-in code instead</Text>
      </TouchableOpacity>

      <Text style={styles.footerText}>
        {isRegister
          ? "We'll email a 6-digit code to verify your real email. New accounts use Gmail."
          : "No password? Use an email code. New accounts are verified by email and must be 18+."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "#E6E8EC",
  },
  toggleRow: { flexDirection: "row", backgroundColor: "#F3F4F6", borderRadius: 14, padding: 4, marginBottom: 18 },
  toggleButton: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  toggleButtonActive: { backgroundColor: "#1F6F78" },
  toggleText: { color: "#667085", fontSize: 15, fontWeight: "600" },
  toggleTextActive: { color: "#FFFFFF" },
  input: { backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#DCE3EA", borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: "#101828", marginBottom: 12 },
  termsRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 12, gap: 10 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: "#98A2B3", alignItems: "center", justifyContent: "center", marginTop: 2, backgroundColor: "#fff" },
  checkboxChecked: { backgroundColor: "#1F6F78", borderColor: "#1F6F78" },
  checkboxMark: { color: "#fff", fontWeight: "800", fontSize: 13 },
  termsText: { flex: 1, color: "#475467", fontSize: 13, lineHeight: 19 },
  disclaimerBox: { backgroundColor: "#FFF8F1", borderWidth: 1, borderColor: "#FEDF89", borderRadius: 14, padding: 12, marginBottom: 12 },
  disclaimerTitle: { color: "#B54708", fontWeight: "800", fontSize: 13, marginBottom: 6 },
  disclaimerText: { color: "#7A2E0E", fontSize: 12, lineHeight: 18 },
  errorText: { color: "#D92D20", fontSize: 14, marginBottom: 12, lineHeight: 20 },
  noticeText: { color: "#027A48", fontSize: 14, marginBottom: 12, lineHeight: 20 },
  submitButton: { backgroundColor: "#1F6F78", borderRadius: 14, paddingVertical: 15, alignItems: "center", marginTop: 4 },
  submitText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  linkButton: { alignItems: "center", marginTop: 14 },
  linkText: { color: "#1F6F78", fontSize: 14, fontWeight: "600" },
  footerText: { marginTop: 16, color: "#667085", fontSize: 13, lineHeight: 18, textAlign: "center" },
});
