import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  apiFetch,
  clearToken,
  getToken,
  setToken,
  setUnauthorizedHandler,
} from "@/lib/api";

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  bio: string | null;
};

type LoginResponse = {
  access_token: string;
  user: { id: number; name: string; email: string };
};

type AuthContextValue = {
  /** Bearer token, or null when signed out. */
  token: string | null;
  /** Signed-in user profile, or null when signed out. */
  user: AuthUser | null;
  /** True while restoring a persisted session on cold start. */
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  requestLoginCode: (
    email: string,
    name?: string
  ) => Promise<{ message: string; dev_code?: string }>;
  signInWithOtp: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (patch: {
    name?: string;
    bio?: string;
  }) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);

  const signOut = useCallback(async () => {
    // Remove this device's push token while the session is still valid.
    try {
      await apiFetch("/auth/push-token", { method: "DELETE" });
    } catch {
      // Signing out must still work when offline or when no token was issued.
    }

    await clearToken();
    setTokenState(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const profile = await apiFetch<AuthUser>("/auth/me");
    setUser(profile);
  }, []);

  // Restore a persisted session on cold start.
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const stored = await getToken();

        if (!active) return;

        if (!stored) {
          return;
        }

        setTokenState(stored);

        const profile = await apiFetch<AuthUser>("/auth/me", {
          token: stored,
        });

        if (active) {
          setUser(profile);
        }
      } catch {
        // Invalid/expired stored token: drop it silently.
        await clearToken();

        if (active) {
          setTokenState(null);
          setUser(null);
        }
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Sign out globally when any authenticated request returns 401.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setTokenState(null);
      setUser(null);
      void clearToken();
    });

    return () => setUnauthorizedHandler(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const data = await apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      auth: false,
      body: { email, password },
    });

    await setToken(data.access_token);
    setTokenState(data.access_token);

    const profile = await apiFetch<AuthUser>("/auth/me", {
      token: data.access_token,
    });

    setUser(profile);
  }, []);

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      await apiFetch("/auth/register", {
        method: "POST",
        auth: false,
        body: { name, email, password },
      });

      await signIn(email, password);
    },
    [signIn]
  );

  const requestLoginCode = useCallback(
    async (email: string, name?: string) =>
      apiFetch<{ message: string; dev_code?: string }>("/auth/request-otp", {
        method: "POST",
        auth: false,
        body: { email, ...(name ? { name } : {}) },
      }),
    []
  );

  const signInWithOtp = useCallback(async (email: string, code: string) => {
    const data = await apiFetch<LoginResponse>("/auth/verify-otp", {
      method: "POST",
      auth: false,
      body: { email, code },
    });

    await setToken(data.access_token);
    setTokenState(data.access_token);

    const profile = await apiFetch<AuthUser>("/auth/me", {
      token: data.access_token,
    });

    setUser(profile);
  }, []);

  const updateProfile = useCallback(
    async (patch: { name?: string; bio?: string }) => {
      const result = await apiFetch<{ user: AuthUser }>("/auth/me", {
        method: "PATCH",
        body: patch,
      });

      setUser(result.user);
    },
    []
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
    },
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      initializing,
      signIn,
      signUp,
      requestLoginCode,
      signInWithOtp,
      signOut,
      refreshUser,
      updateProfile,
      changePassword,
    }),
    [
      token,
      user,
      initializing,
      signIn,
      signUp,
      requestLoginCode,
      signInWithOtp,
      signOut,
      refreshUser,
      updateProfile,
      changePassword,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
}
