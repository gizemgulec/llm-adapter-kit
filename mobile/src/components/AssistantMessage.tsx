import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import type { ChatMessage } from "../types";
import { parseAnswer } from "../utils/answerText";
import { AnswerHeadline } from "./AnswerHeadline";
import { SourceList } from "./SourceList";

type Props = {
  message: ChatMessage;
  onToggleSource: () => void;
};

export function AssistantMessage({ message, onToggleSource }: Props) {
  const { status, sources = [] } = message;
  const { verdict, headline, body } = parseAnswer(message.content, status === "streaming");

  return (
    <View style={styles.box}>
      {status === "streaming" && !headline && !body ? (
        <View style={styles.waiting}>
          <ActivityIndicator color={colors.link} />
          {message.progress !== undefined && <Text style={styles.progress}>{message.progress}</Text>}
        </View>
      ) : (
        <>
          {verdict && <AnswerHeadline verdict={verdict} headline={headline} />}
          {body !== "" && <Text style={[styles.text, status === "error" && styles.textError]}>{body}</Text>}
        </>
      )}
      {status === "done" && sources.length > 0 && <SourceList sources={sources} onToggle={onToggleSource} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderTopLeftRadius: 6,
    padding: 18,
    marginTop: 14,
  },
  waiting: { flexDirection: "row", alignItems: "center", gap: 10 },
  progress: { fontFamily: fonts.medium, fontSize: 15, color: colors.muted },
  text: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 25, color: colors.text },
  textError: { color: colors.accent },
});
