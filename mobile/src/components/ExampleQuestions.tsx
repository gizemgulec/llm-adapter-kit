import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import { ArrowIcon } from "./icons";

const EXAMPLES = ["Alkollü kaza yaparsam kasko öder mi?", "Deprem hasarı kaskoya dahil mi?"];

// Tapping an example asks it.
export function ExampleQuestions({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <View>
      <Text style={styles.label}>Örnek sorular</Text>
      {EXAMPLES.map((question) => (
        <TouchableOpacity key={question} style={styles.row} onPress={() => onAsk(question)} accessibilityRole="button">
          <Text style={styles.question}>{question}</Text>
          <ArrowIcon />
        </TouchableOpacity>
      ))}
      <Text style={styles.hint}>Ardından "Peki trafik sigortası?" gibi takip soruları sorabilirsin.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.semiBold, fontSize: 16, color: colors.muted },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.line,
  },
  question: { flex: 1, fontFamily: fonts.semiBold, fontSize: 16, color: colors.text },
  hint: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 12 },
});
