import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";

// Passed to useFonts in App.tsx, which loads them before the first screen.
export const fontFiles = { Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold };

// Each weight is a font of its own, so set fontFamily instead of fontWeight.
export const fonts = {
  medium: "Figtree_500Medium",
  semiBold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
};
