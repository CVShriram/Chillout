import { DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { AuthProvider } from "@/lib/auth-context";
import { LocationProvider } from "@/lib/location-context";
import { NotificationSetup } from "@/lib/notifications";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AuthProvider>
      <LocationProvider>
        <ThemeProvider value={DefaultTheme}>
          <NotificationSetup />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="activity/[id]" />
            <Stack.Screen name="community/[id]" />
            <Stack.Screen name="community/new" />
            <Stack.Screen name="forgot-password" />
            <Stack.Screen name="email-otp" />
          </Stack>
        </ThemeProvider>
      </LocationProvider>
    </AuthProvider>
  );
}
