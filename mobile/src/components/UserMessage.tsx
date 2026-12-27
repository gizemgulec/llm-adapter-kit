import { StyleSheet, Text, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";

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
    backgroundColor: colors.navy,
    borderRadius: 20,
    borderBottomRightRadius: 6,
    paddingVertical: 12,
    paddingHorizontal: 18,
    marginTop: 14,
  },
  text: { fontFamily: fonts.medium, color: colors.surface, fontSize: 16, lineHeight: 22 },
});
