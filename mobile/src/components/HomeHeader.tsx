import { StyleSheet, Text, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import { CarIllustration } from "./CarIllustration";
import { ShieldIcon } from "./icons";

export function HomeHeader() {
  return (
    <View style={styles.header}>
      <View style={styles.brand}>
        <ShieldIcon />
        <Text style={styles.name}>Sigorta AI Asistan</Text>
      </View>
      <Text style={styles.headline} accessibilityRole="header">
        Kasko veya trafik sigortası hakkında bir soru sor
      </Text>
      <View style={styles.car}>
        <CarIllustration />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.navy,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: "hidden",
    paddingTop: 12,
    paddingHorizontal: 20,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { fontFamily: fonts.semiBold, fontSize: 18, color: colors.surface },
  headline: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 34, color: colors.surface, marginTop: 20 },
  // The proportions of the drawing; limited in height so it doesn't fill a tablet.
  car: { width: "100%", maxWidth: 480, alignSelf: "center", aspectRatio: 1510 / 532, marginTop: 12 },
});
