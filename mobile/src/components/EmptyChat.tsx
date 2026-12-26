import { StyleSheet, Text, View } from "react-native";

// Shown before the first question.
export function EmptyChat({ hasPolicy }: { hasPolicy: boolean }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.subtitle}>{hasPolicy ? "Seçtiğin poliçe hakkında bir soru sor" : "Kasko veya trafik sigortası hakkında bir soru sor"}</Text>
      <Text style={styles.hint}>
        {hasPolicy
          ? "Örn: Poliçem ne zaman bitiyor? Alkollü kaza yaparsam poliçem karşılar mı?"
          : 'Örn: Alkollü kaza yaparsam kasko öder mi? Ardından "Peki trafik sigortası?" gibi takip soruları sorabilirsin.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { marginTop: 24 },
  subtitle: { fontSize: 15, color: "#666", marginBottom: 8 },
  hint: { fontSize: 14, lineHeight: 20, color: "#888" },
});
