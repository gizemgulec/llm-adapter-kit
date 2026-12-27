import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { colors } from "./src/colors";
import { fontFiles } from "./src/fonts";
import { FirstScreen } from "./src/screens/firstScreen";

// Keeps the splash screen until the fonts are loaded, so no empty screen appears after it.
void SplashScreen.preventAutoHideAsync();

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);

  // If the fonts can't be loaded, the app still works with the system font.
  const ready = fontsLoaded || fontError !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return <View style={styles.background} />;

  return (
    // Without the initial metrics it renders nothing at first: a white screen flashed after the splash screen.
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={styles.background}>
      <StatusBar style="light" />
      <FirstScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: colors.navy },
});
