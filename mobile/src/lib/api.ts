import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Central API configuration for the Hangout app.
 *
 * The development base URL is derived automatically from the Expo dev
 * server host so the app keeps working when the machine's LAN IP changes
 * (previously this was hardcoded to a stale hotspot address).
 *
 * Resolution order:
 *   1. EXPO_PUBLIC_API_URL environment variable (explicit override)
 *   2. Expo dev server host (works in Expo Go on a real device)
 *   3. Android emulator loopback alias (10.0.2.2)
 *   4. localhost (web / iOS simulator)
 */

const API_PORT = 8000;

function resolveApiBaseUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL;

  if (explicit && explicit.trim().length > 0) {
    return explicit.trim().replace(/\/+$/, "");
  }

  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | undefined)
      ?.debuggerHost ??
    "";

  const host = hostUri.split(":")[0];

  if (host && host !== "localhost" && host !== "127.0.0.1") {
    return `http://${host}:${API_PORT}`;
  }

  if (Platform.OS === "android") {
    return `http://10.0.2.2:${API_PORT}`;
  }

  return `http://localhost:${API_PORT}`;
}

export const API_BASE_URL = resolveApiBaseUrl();

export const TOKEN_STORAGE_KEY = "hangout_access_token";

/**
 * Error thrown by apiFetch. `status` is 0 for network/connection failures.
 */
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Token storage.
 *
 * Prefers expo-secure-store (encrypted keychain / Android keystore) on native
 * platforms. SecureStore has no web implementation, so web falls back to
 * AsyncStorage (which maps to localStorage).
 */

const USE_SECURE_STORE = Platform.OS !== "web";

export async function getToken(): Promise<string | null> {
  try {
    if (USE_SECURE_STORE) {
      return await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
    }

    return await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function setToken(token: string): Promise<void> {
  if (USE_SECURE_STORE) {
    try {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
      return;
    } catch {
      // Fall through to AsyncStorage if SecureStore is unavailable.
    }
  }

  await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export async function clearToken(): Promise<void> {
  if (USE_SECURE_STORE) {
    try {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore and also clear the AsyncStorage copy below.
    }
  }

  await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
}

/**
 * Global handler invoked whenever an authenticated request returns 401.
 * The AuthContext registers a listener so expired sessions sign the user out
 * from anywhere in the app.
 */
type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

type ApiFetchOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  body?: unknown;
  /** Attach the stored bearer token. Defaults to true. */
  auth?: boolean;
  /** Explicit token to use instead of reading storage. */
  token?: string | null;
  /** Skip JSON parsing and return the raw Response. */
  raw?: boolean;
};

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const { method = "GET", body, auth = true, token } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (auth) {
    const bearer = token ?? (await getToken());

    if (!bearer) {
      throw new ApiError(401, "You need to sign in first.");
    }

    headers.Authorization = `Bearer ${bearer}`;
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      `Could not reach the server at ${API_BASE_URL}. ` +
        "Make sure the backend is running and your phone is on the same Wi-Fi network."
    );
  }

  const text = await response.text();
  let data: unknown = null;

  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (response.status === 401 && auth && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;

    if (data && typeof data === "object" && "detail" in data) {
      const raw = (data as { detail: unknown }).detail;

      if (typeof raw === "string") {
        detail = raw;
      } else if (Array.isArray(raw)) {
        detail = raw
          .map((item) =>
            item && typeof item === "object" && "msg" in item
              ? String((item as { msg: unknown }).msg)
              : String(item)
          )
          .join(", ");
      }
    } else if (typeof data === "string" && data.length > 0) {
      detail = data;
    }

    throw new ApiError(response.status, detail);
  }

  return data as T;
}
