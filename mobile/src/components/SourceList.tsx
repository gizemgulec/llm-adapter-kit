import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import type { Source } from "../types";
import { shortTitle } from "../utils/shortTitle";
import { ChevronIcon, DocumentIcon } from "./icons";

type Props = {
  sources: Source[];
  onToggle: () => void;
};

// The documents an answer cites, one line per article.
export function SourceList({ sources, onToggle }: Props) {
  return (
    <View style={styles.list}>
      {sources.map((source) => (
        <SourceItem key={source.id} source={source} onToggle={onToggle} />
      ))}
    </View>
  );
}

// Tapping the title shows or hides the full text.
function SourceItem({ source, onToggle }: { source: Source; onToggle: () => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <TouchableOpacity
        style={styles.row}
        onPress={() => {
          onToggle();
          setExpanded((previous) => !previous);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Kaynak: ${source.title}`}
        accessibilityState={{ expanded }}
      >
        <DocumentIcon />
        <Text style={styles.title}>{shortTitle(source.title)}</Text>
        <ChevronIcon up={expanded} />
      </TouchableOpacity>
      {expanded && <Text style={styles.text}>{source.content}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderTopWidth: 1.5, borderTopColor: colors.line, marginTop: 14, paddingTop: 4, marginBottom: -8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingVertical: 6 },
  title: { flex: 1, fontFamily: fonts.semiBold, fontSize: 14, lineHeight: 19, color: colors.link },
  text: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 21, color: colors.muted, marginBottom: 10 },
});
