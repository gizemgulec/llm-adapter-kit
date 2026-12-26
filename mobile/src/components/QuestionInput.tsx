import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import { MAX_QUESTION_LENGTH } from "../limits";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  loading: boolean;
  error: string;
};

export function QuestionInput({ value, onChange, onSubmit, placeholder, loading, error }: Props) {
  return (
    <View style={styles.bar}>
      {error !== "" && <Text style={styles.error}>{error}</Text>}
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          value={value}
          onChangeText={onChange}
          multiline
          maxLength={MAX_QUESTION_LENGTH}
        />
        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={onSubmit}
          disabled={loading}
        >
          <Text style={styles.buttonText}>{loading ? "…" : "Sor"}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.characterCount}>
        {value.length}/{MAX_QUESTION_LENGTH}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
    borderTopColor: "#e5e5e5",
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  error: { color: colors.accent, marginBottom: 6, fontSize: 14 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#ddd",
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: "center",
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: colors.surface, fontSize: 16, fontWeight: "600" },
  characterCount: { alignSelf: "flex-end", color: colors.muted, fontSize: 12, marginTop: 4 },
});
