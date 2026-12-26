import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity } from "react-native";
import { colors } from "../colors";

// Longer source texts are cut to this many lines until the user taps them.
const COLLAPSED_LINES = 6;

type Props = {
  content: string;
  onToggle: () => void;
};

// The text of a cited source. Long texts start collapsed; tapping one shows or hides the rest.
export function SourceText({ content, onToggle }: Props) {
  const [expanded, setExpanded] = useState(false);
  // Known only after layout, because it depends on the screen width and font size.
  const [expandable, setExpandable] = useState(false);

  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.6}
      disabled={!expandable}
      onPress={() => {
        onToggle();
        setExpanded((previous) => !previous);
      }}
      accessibilityRole={expandable ? "button" : undefined}
      accessibilityState={expandable ? { expanded } : undefined}
    >
      <Text
        style={styles.text}
        numberOfLines={expanded ? undefined : COLLAPSED_LINES}
        // A cut text may report only its visible lines, so a text of exactly this many lines counts too.
        onTextLayout={(event) => setExpandable(event.nativeEvent.lines.length >= COLLAPSED_LINES)}
      >
        {content}
      </Text>
      {expandable && <Text style={styles.toggle}>{expanded ? "Daha az göster" : "Tamamını göster"}</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 4, marginBottom: 8 },
  text: { fontSize: 14, lineHeight: 20, color: "#555" },
  toggle: { fontSize: 14, fontWeight: "600", color: colors.accent, marginTop: 6 },
});
