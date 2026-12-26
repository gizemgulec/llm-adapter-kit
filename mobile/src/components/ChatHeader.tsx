import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";

type Props = {
  showNewChat: boolean;
  disabled: boolean;
  onNewChat: () => void;
};

export function ChatHeader({ showNewChat, disabled, onNewChat }: Props) {
  return (
    <View style={styles.header}>
      <Text style={styles.title}>Sigorta AI Asistan</Text>
      {showNewChat && (
        <TouchableOpacity onPress={onNewChat} disabled={disabled}>
          <Text style={[styles.newChat, disabled && styles.disabledText]}>Yeni sohbet</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  title: { fontSize: 24, fontWeight: "bold", color: colors.dark },
  newChat: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  disabledText: { opacity: 0.4 },
});
