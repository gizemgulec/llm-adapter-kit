import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { colors } from "../colors";
import type { ChatMessage } from "../types";
import { displayAnswer } from "../utils/answerText";
import { SourceList } from "./SourceList";

type Props = {
  message: ChatMessage;
  onToggleSource: () => void;
};

export function AssistantMessage({ message, onToggleSource }: Props) {
  const { status, sources = [] } = message;
  const answer = displayAnswer(message.content, status === "streaming");

  return (
    <View style={[styles.box, status === "error" && styles.boxError]}>
      {status === "streaming" && answer === "" ? (
        <View style={styles.waiting}>
          <ActivityIndicator />
          {message.progress !== undefined && <Text style={styles.progress}>{message.progress}</Text>}
        </View>
      ) : (
        <Text style={[styles.text, status === "error" && styles.textError]}>{answer}</Text>
      )}
      {status === "done" && sources.length > 0 && <SourceList sources={sources} onToggle={onToggleSource} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
  },
  boxError: { borderLeftColor: colors.muted },
  waiting: { flexDirection: "row", alignItems: "center", gap: 10 },
  progress: { fontSize: 14, color: "#666" },
  text: { fontSize: 16, lineHeight: 24, color: "#333" },
  textError: { color: colors.accent },
});
