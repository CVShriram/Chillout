import { useEffect } from "react";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

/**
 * Show incoming notifications while the app is open. Remote delivery itself is
 * best-effort: Expo Go on Android cannot receive remote pushes, and a release
 * build needs APNs credentials configured in EAS.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

type ExpoConfigWithEas = {
  extra?: { eas?: { projectId?: string } };
};

function getProjectId(): string | undefined {
  const fromConfig = (
    Constants.expoConfig as ExpoConfigWithEas | null | undefined
  )?.extra?.eas?.projectId;

  return (
    fromConfig ??
    Constants.easConfig?.projectId ??
    process.env.EXPO_PUBLIC_EXPO_PROJECT_ID ??
    undefined
  );
}

async function registerTokenWithBackend(token: string) {
  try {
    await apiFetch("/auth/push-token", {
      method: "POST",
      body: { token },
    });
  } catch {
    // Push is an enhancement. Never block sign-in because registration failed.
  }
}

async function registerForPushNotifications() {
  if (Platform.OS === "web") {
    return;
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("hangout-default", {
      name: "Chillout",
      description: "Messages and polls in your hangouts",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#E85D68",
    });
  }

  let permission = await Notifications.getPermissionsAsync();

  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync();
  }

  const provisional =
    permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

  if (!permission.granted && !provisional) {
    return;
  }

  const projectId = getProjectId();

  // Without a project ID Expo cannot mint a push token. Local notifications and
  // notification taps still work, so fail quietly instead of prompting users.
  if (!projectId) {
    return;
  }

  const token = await Notifications.getExpoPushTokenAsync({ projectId });

  if (token.data) {
    await registerTokenWithBackend(token.data);
  }
}

function redirectFromNotification(router: ReturnType<typeof useRouter>, url: unknown) {
  if (typeof url !== "string" || !url.startsWith("/")) {
    return;
  }

  router.push(url as Parameters<typeof router.push>[0]);
  void Notifications.clearLastNotificationResponseAsync();
}

/** Root-layout side effects: push token registration and notification deep links. */
export function NotificationSetup() {
  const router = useRouter();
  const { token, user } = useAuth();

  useEffect(() => {
    let active = true;

    (async () => {
      const response = await Notifications.getLastNotificationResponseAsync();

      if (active && response) {
        redirectFromNotification(
          router,
          response.notification.request.content.data?.url
        );
      }
    })();

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        redirectFromNotification(
          router,
          response.notification.request.content.data?.url
        );
      }
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);

  useEffect(() => {
    if (!token || !user || Platform.OS === "web") {
      return;
    }

    void registerForPushNotifications().catch(() => {
      // Offline devices can retry on the next launch or sign-in.
    });

    const subscription = Notifications.addPushTokenListener((pushToken) => {
      void registerTokenWithBackend(pushToken.data);
    });

    return () => subscription.remove();
  }, [token, user?.id]);

  return null;
}
