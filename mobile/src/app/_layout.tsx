import { DefaultTheme, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import AppTabs from "@/components/app-tabs";
import { AuthProvider } from "@/lib/auth-context";

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  return (
    <AuthProvider>
      <ThemeProvider value={DefaultTheme}>
        <AppTabs />
      </ThemeProvider>
    </AuthProvider>
  );
}
