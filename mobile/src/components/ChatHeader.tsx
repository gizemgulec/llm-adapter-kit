import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import { BackIcon } from "./icons";

type Props = {
  // What the conversation is about, such as the selected policy.
  subtitle: string;
  disabled: boolean;
  // Both the back button and "Yeni sohbet" end the conversation: the app keeps only one.
  onNewChat: () => void;
};

export function ChatHeader({ subtitle, disabled, onNewChat }: Props) {
  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={[styles.back, disabled && styles.disabled]}
        onPress={onNewChat}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Ana ekrana dön"
      >
        <BackIcon />
      </TouchableOpacity>
      <View style={styles.titles}>
        <Text style={styles.title}>Sigorta AI Asistan</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <TouchableOpacity
        style={[styles.newChat, disabled && styles.disabled]}
        onPress={onNewChat}
        disabled={disabled}
        accessibilityRole="button"
      >
        <Text style={styles.newChatText}>Yeni sohbet</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.navy,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 14,
  },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.4 },
  titles: { flex: 1, marginLeft: 4 },
  newChat: {
    minHeight: 36,
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#4e5f9c",
    borderRadius: 18,
    paddingHorizontal: 14,
    marginRight: 8,
  },
  newChatText: { fontFamily: fonts.semiBold, fontSize: 14, color: colors.surface },
  title: { fontFamily: fonts.semiBold, fontSize: 18, color: colors.surface },
  subtitle: { fontFamily: fonts.medium, fontSize: 14, color: "#c9d1e6", marginTop: 2 },
});
