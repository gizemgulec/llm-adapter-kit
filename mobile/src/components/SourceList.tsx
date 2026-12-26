import { StyleSheet, Text, View } from "react-native";
import { colors } from "../colors";
import type { Source } from "../types";
import { groupSources } from "../utils/groupSources";
import { SourceText } from "./SourceText";

type Props = {
  sources: Source[];
  onToggle: () => void;
};

// The documents an answer cites, one heading per article.
export function SourceList({ sources, onToggle }: Props) {
  return (
    <View style={styles.list}>
      <Text style={styles.label}>Kaynaklar:</Text>
      {groupSources(sources).map((group) => (
        <View key={group.title} style={styles.group}>
          <Text style={styles.title}>{group.title}</Text>
          {group.parts.map((source) => (
            <SourceText key={source.id} content={source.content} onToggle={onToggle} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 12 },
  label: { fontWeight: "700", marginBottom: 4, color: colors.dark },
  group: { borderTopWidth: 1, borderTopColor: "#eee", paddingTop: 8, marginTop: 8 },
  title: { fontSize: 13, fontWeight: "600", color: "#666" },
});
