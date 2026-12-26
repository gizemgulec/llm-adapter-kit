import { StyleSheet, Text, View } from "react-native";

// Shown before the first question.
export function EmptyChat() {
  return (
    <View style={styles.empty}>
      <Text style={styles.subtitle}>Poliçen hakkında bir soru sor</Text>
      <Text style={styles.hint}>
        Örn: Alkollü kaza yaparsam kasko öder mi? Ardından "Peki trafik sigortası?" gibi takip
        soruları sorabilirsin.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { marginTop: 24 },
  subtitle: { fontSize: 15, color: "#666", marginBottom: 8 },
  hint: { fontSize: 14, lineHeight: 20, color: "#888" },
});
