import { useEffect } from "react";
import { BackHandler } from "react-native";

// While active, Android's back button or gesture calls onBack instead of closing the app.
// Never fires on iOS, which has no such button.
export function useAndroidBack(active: boolean, onBack: () => void) {
  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true; // handled: Android does nothing more
    });
    return () => subscription.remove();
  }, [active, onBack]);
}
