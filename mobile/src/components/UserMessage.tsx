import { StyleSheet, Text, View } from "react-native";
import { colors } from "../colors";

export function UserMessage({ content }: { content: string }) {
  return (
    <View style={styles.bubble}>
      <Text style={styles.text}>{content}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: colors.dark,
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 16,
  },
  text: { color: colors.surface, fontSize: 16, lineHeight: 22 },
});
