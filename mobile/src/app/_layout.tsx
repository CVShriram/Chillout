import { DefaultTheme, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import AppTabs from "@/components/app-tabs";
import { AuthProvider } from "@/lib/auth-context";
import { LocationProvider } from "@/lib/location-context";

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  return (
    <AuthProvider>
      <LocationProvider>
        <ThemeProvider value={DefaultTheme}>
          <AppTabs />
        </ThemeProvider>
      </LocationProvider>
    </AuthProvider>
  );
}
