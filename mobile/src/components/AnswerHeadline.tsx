import { StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";
import { colors } from "../colors";
import { fonts } from "../fonts";
import type { Verdict } from "../utils/answerText";
import { CheckIcon, CrossIcon, MarkIcon } from "./icons";

const LOOKS: Record<Verdict, { background: string; icon: ReactNode }> = {
  yes: { background: "#d8efe0", icon: <CheckIcon color="#1f6b3f" /> },
  no: { background: "#f8dfe0", icon: <CrossIcon color="#b33230" /> },
  caution: { background: "#fbe8bd", icon: <MarkIcon color="#7a4b00" /> },
  info: { background: "#dde5f6", icon: <MarkIcon color={colors.link} info /> },
};

// The answer in a few words. The icon repeats what the headline says, so it has no label of its own.
export function AnswerHeadline({ verdict, headline }: { verdict: Verdict; headline: string }) {
  const { background, icon } = LOOKS[verdict];
  return (
    <View style={styles.row}>
      <View style={[styles.icon, { backgroundColor: background }]}>{icon}</View>
      <Text style={styles.headline}>{headline}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, marginBottom: 8 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  headline: { flex: 1, fontFamily: fonts.bold, fontSize: 20, lineHeight: 28, color: colors.text, marginTop: 1 },
});
