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
 * Turn a server-stored media path (e.g. `/media/3/abc.jpg`) into an absolute
 * URL the mobile Image component can load. Absolute URLs pass through.
 */
export function resolveMediaUrl(path: string | null | undefined): string {
  if (!path) {
    return "";
  }

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `${API_BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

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
      `Could not reach the server (${API_BASE_URL}). The server may be waking up (wait 30-60s and try again) or your internet connection may be down.`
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

export type UploadFilePart = {
  uri: string;
  name: string;
  type: string;
};

/**
 * Send a multipart body using React Native's XMLHttpRequest.
 *
 * Expo's global `fetch` is a WinterCG implementation (since SDK 52) that
 * cannot serialise React Native's `{ uri, name, type }` FormData file parts —
 * it throws "Unsupported FormDataPart implementation", which surfaces to users
 * as "Could not reach the server to upload." RN's XMLHttpRequest supports
 * those file parts natively, so album uploads go through it instead.
 */
function sendFormData(
  url: string,
  form: FormData,
  bearer: string
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();

    request.open("POST", url);
    request.setRequestHeader("Accept", "application/json");
    request.setRequestHeader("Authorization", `Bearer ${bearer}`);

    request.onload = () => {
      resolve({
        status: request.status,
        text: request.responseText ?? "",
      });
    };

    request.onerror = () => {
      reject(new ApiError(0, "Could not reach the server to upload."));
    };

    request.send(form);
  });
}

/**
 * Upload a single photo/video to a hangout's shared album.
 *
 * Uses multipart/form-data, so it cannot go through `apiFetch` (which always
 * sends JSON). The Authorization header is still attached; the boundary and
 * content type are set automatically by XMLHttpRequest.
 */
export async function uploadActivityMedia(
  activityId: number | string,
  file: UploadFilePart,
  mediaType: "photo" | "video",
  caption?: string,
  token?: string | null
): Promise<unknown> {
  const bearer = token ?? (await getToken());

  if (!bearer) {
    throw new ApiError(401, "You need to sign in first.");
  }

  const form = new FormData();

  form.append("file", {
    uri: file.uri,
    name: file.name,
    type: file.type,
  } as unknown as Blob);

  form.append("media_type", mediaType);

  if (caption && caption.trim().length > 0) {
    form.append("caption", caption.trim());
  }

  const { status, text } = await sendFormData(
    `${API_BASE_URL}/activities/${activityId}/media`,
    form,
    bearer
  );

  let data: unknown = null;

  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (status < 200 || status >= 300) {
    let detail = `Upload failed (${status}).`;

    if (data && typeof data === "object" && "detail" in data) {
      const raw = (data as { detail: unknown }).detail;

      if (typeof raw === "string") {
        detail = raw;
      }
    }

    throw new ApiError(status, detail);
  }

  return data;
}

export type CommunityPostInput = {
  kind: "update" | "event";
  title?: string;
  body?: string;
  startTime?: string;
  locationName?: string;
  externalUrl?: string;
  images?: UploadFilePart[];
};

/**
 * Publish an update or event to a community feed.
 *
 * The backend endpoint is multipart because events may carry images, so this
 * reuses the XMLHttpRequest path (see `sendFormData`) rather than `apiFetch`.
 */
export async function createCommunityPost(
  communityId: number | string,
  input: CommunityPostInput,
  token?: string | null
): Promise<{ post: unknown }> {
  const bearer = token ?? (await getToken());

  if (!bearer) {
    throw new ApiError(401, "You need to sign in first.");
  }

  const form = new FormData();

  form.append("kind", input.kind);

  if (input.title && input.title.trim()) {
    form.append("title", input.title.trim());
  }

  if (input.body && input.body.trim()) {
    form.append("body", input.body.trim());
  }

  if (input.startTime) {
    form.append("start_time", input.startTime);
  }

  if (input.locationName && input.locationName.trim()) {
    form.append("location_name", input.locationName.trim());
  }

  if (input.externalUrl && input.externalUrl.trim()) {
    form.append("external_url", input.externalUrl.trim());
  }

  for (const file of input.images ?? []) {
    form.append("files", {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as unknown as Blob);
  }

  const { status, text } = await sendFormData(
    `${API_BASE_URL}/communities/${communityId}/posts`,
    form,
    bearer
  );

  let data: unknown = null;

  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (status < 200 || status >= 300) {
    let detail = `Could not publish (${status}).`;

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
    }

    throw new ApiError(status, detail);
  }

  return data as { post: unknown };
}
