import { DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { AuthProvider } from "@/lib/auth-context";
import { LocationProvider } from "@/lib/location-context";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AuthProvider>
      <LocationProvider>
        <ThemeProvider value={DefaultTheme}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="activity/[id]" />
            <Stack.Screen name="community/[id]" />
            <Stack.Screen name="community/new" />
          </Stack>
        </ThemeProvider>
      </LocationProvider>
    </AuthProvider>
  );
}
