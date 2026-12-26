import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import type { PolicySummary } from "../types";

type Props = {
  policies: PolicySummary[];
  // undefined: no policy, questions are about the general terms.
  selectedId: string | undefined;
  onSelect: (id: string | undefined) => void;
  disabled: boolean;
  failed: boolean;
  onRetry: () => void;
};

export function PolicyPicker({ policies, selectedId, onSelect, disabled, failed, onRetry }: Props) {
  if (failed) {
    return (
      <TouchableOpacity style={styles.retry} onPress={onRetry} accessibilityRole="button">
        <Text style={styles.note}>
          Örnek poliçeler yüklenemedi. <Text style={styles.retryText}>Tekrar dene</Text>
        </Text>
      </TouchableOpacity>
    );
  }
  if (policies.length === 0) return null;

  const options: { id: string | undefined; title: string }[] = [{ id: undefined, title: "Poliçesiz" }, ...policies];
  return (
    <View style={styles.picker}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.options}
        keyboardShouldPersistTaps="handled"
      >
        {options.map(({ id, title }) => {
          const selected = id === selectedId;
          return (
            <TouchableOpacity
              key={id ?? "none"}
              style={[styles.option, selected && styles.optionSelected, disabled && styles.optionDisabled]}
              onPress={() => onSelect(id)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{title}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {selectedId !== undefined && (
        <Text style={[styles.note, styles.sampleNote]}>Bu bir örnek poliçedir, bilgileri gerçek değildir.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { paddingBottom: 8 },
  options: { paddingHorizontal: 20, gap: 8 },
  option: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 16,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  optionSelected: { backgroundColor: colors.dark, borderColor: colors.dark },
  optionDisabled: { opacity: 0.5 },
  optionText: { fontSize: 14, color: colors.dark },
  optionTextSelected: { color: colors.surface, fontWeight: "600" },
  note: { fontSize: 13, color: "#666" },
  sampleNote: { paddingHorizontal: 20, marginTop: 8 },
  retry: { paddingHorizontal: 20, paddingBottom: 8 },
  retryText: { color: colors.accent, fontWeight: "600" },
});
