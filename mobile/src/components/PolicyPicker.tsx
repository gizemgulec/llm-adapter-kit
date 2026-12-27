import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors } from "../colors";
import { fonts } from "../fonts";
import type { PolicySummary } from "../types";
import { CheckIcon, DocumentIcon, ShieldIcon } from "./icons";

type Props = {
  policies: PolicySummary[];
  // undefined: no policy, questions are about the general terms.
  selectedId: string | undefined;
  onSelect: (id: string | undefined) => void;
  failed: boolean;
  onRetry: () => void;
};

export function PolicyPicker({ policies, selectedId, onSelect, failed, onRetry }: Props) {
  if (failed) {
    return (
      <TouchableOpacity onPress={onRetry} accessibilityRole="button">
        <Text style={styles.note}>
          Örnek poliçeler yüklenemedi. <Text style={styles.retry}>Tekrar dene</Text>
        </Text>
      </TouchableOpacity>
    );
  }
  if (policies.length === 0) return null;

  return (
    <View>
      <View style={styles.cards}>
        <TouchableOpacity
          style={[styles.card, styles.noPolicy, selectedId === undefined && styles.cardSelected]}
          onPress={() => onSelect(undefined)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedId === undefined }}
        >
          <ShieldIcon size={24} />
          <View style={styles.noPolicyText}>
            <Text style={styles.cardTitle}>Poliçesiz</Text>
            <Text style={styles.description}>Genel şartlara göre cevap</Text>
          </View>
          {selectedId === undefined && <SelectedMark />}
        </TouchableOpacity>
        {policies.map(({ id, title }) => {
          const selected = id === selectedId;
          return (
            <TouchableOpacity
              key={id}
              style={[styles.card, selected && styles.cardSelected]}
              onPress={() => onSelect(id)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <View style={styles.cardTop}>
                <DocumentIcon size={24} />
                {selected && <SelectedMark />}
              </View>
              <Text style={[styles.cardTitle, styles.policyTitle]}>{title}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {selectedId !== undefined && (
        <Text style={[styles.note, styles.sampleNote]}>Bu bir örnek poliçedir, bilgileri gerçek değildir.</Text>
      )}
    </View>
  );
}

function SelectedMark() {
  return (
    <View style={styles.check}>
      <CheckIcon />
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: {
    flexGrow: 1,
    flexBasis: "45%",
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.line,
    padding: 14,
  },
  cardSelected: { borderColor: colors.navy },
  noPolicy: { flexBasis: "100%", flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  noPolicyText: { flex: 1 },
  description: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", height: 24 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontFamily: fonts.semiBold, fontSize: 16, lineHeight: 21, color: colors.text },
  policyTitle: { marginTop: 10 },
  note: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
  sampleNote: { marginTop: 10 },
  retry: { fontFamily: fonts.semiBold, color: colors.accent },
});
