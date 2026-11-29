import React, { useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isRegister = mode === "register";

  async function submit() {
    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (isRegister && !trimmedName) {
      setError("Please enter your name.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      if (isRegister) {
        await signUp(trimmedName, trimmedEmail, password);
      } else {
        await signIn(trimmedEmail, password);
      }

      setPassword("");
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.logo}>CHILLOUT</Text>

      <Text style={styles.title}>
        {isRegister ? "Join Chillout" : "Welcome back"}
      </Text>

      <Text style={styles.subtitle}>
        {isRegister
          ? "Create an account to start joining hangouts."
          : "Sign in to join hangouts and meet people."}
      </Text>

      {isRegister && (
        <TextInput
          style={styles.input}
          placeholder="Your name"
          placeholderTextColor="#9A968F"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
      )}

      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor="#9A968F"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />

      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#9A968F"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
      />

      {error !== "" && <Text style={styles.error}>{error}</Text>}

      <TouchableOpacity
        style={styles.button}
        onPress={submit}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.buttonText}>
            {isRegister ? "Create Account" : "Sign In"}
          </Text>
        )}
      </TouchableOpacity>

      {isRegister ? null : (
        <TouchableOpacity
          onPress={() =>
            router.push({
              pathname: "/forgot-password",
              params: { email: email.trim() },
            })
          }
          activeOpacity={0.8}
        >
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        onPress={() =>
          router.push({
            pathname: "/email-otp",
            params: { email: email.trim() },
          })
        }
        activeOpacity={0.8}
      >
        <Text style={styles.forgotText}>Sign in with an email code</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.switch}
        onPress={() => {
          setMode(isRegister ? "login" : "register");
          setError("");
        }}
        activeOpacity={0.8}
      >
        <Text style={styles.switchText}>
          {isRegister
            ? "Already have an account? Sign in"
            : "New here? Create an account"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    padding: 24,
    width: "100%",
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },

  logo: {
    color: "#171717",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 3,
    textAlign: "center",
  },

  title: {
    color: "#171717",
    fontSize: 25,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 18,
  },

  subtitle: {
    color: "#6D6A66",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
    marginBottom: 20,
  },

  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E0DB",
    borderRadius: 14,
    color: "#171717",
    paddingHorizontal: 15,
    paddingVertical: 14,
    fontSize: 14,
    marginBottom: 12,
  },

  error: {
    color: "#B34E5A",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 10,
  },

  button: {
    backgroundColor: "#E85D68",
    borderRadius: 15,
    minHeight: 50,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },

  buttonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
  },

  switch: {
    alignItems: "center",
    paddingVertical: 15,
  },

  switchText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },
  forgotText: {
    color: "#57534E",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    textDecorationLine: "underline",
    marginTop: 12,
  },
});
