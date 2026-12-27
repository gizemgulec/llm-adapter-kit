import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import { MAX_QUESTION_LENGTH } from "../limits";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  // A short text under the input.
  note?: string | undefined;
  loading: boolean;
  error: string;
};

export function QuestionInput({ value, onChange, onSubmit, placeholder, note, loading, error }: Props) {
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
          // Enter sends the question instead of adding a line. Like the button, it does nothing while loading.
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={() => {
            if (!loading) onSubmit();
          }}
          maxLength={MAX_QUESTION_LENGTH}
        />
        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={onSubmit}
          disabled={loading}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{loading ? "…" : "Sor"}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.footer}>
        <Text style={styles.note}>{note}</Text>
        <Text style={styles.characterCount}>
          {value.length}/{MAX_QUESTION_LENGTH}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 6,
  },
  error: { fontFamily: fonts.medium, color: colors.accent, marginBottom: 8, fontSize: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 20,
    paddingLeft: 16,
    paddingRight: 7,
    paddingVertical: 7,
  },
  input: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.text,
    maxHeight: 120,
    paddingTop: 6,
    paddingBottom: 6,
  },
  button: {
    minWidth: 70,
    minHeight: 50,
    backgroundColor: colors.accent,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { fontFamily: fonts.bold, color: colors.surface, fontSize: 17 },
  footer: { flexDirection: "row", gap: 12, marginTop: 8, paddingHorizontal: 6 },
  note: { flex: 1, fontFamily: fonts.medium, color: colors.muted, fontSize: 13 },
  characterCount: { fontFamily: fonts.medium, color: colors.muted, fontSize: 13 },
});
