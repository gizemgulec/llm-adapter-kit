import { ScrollView, StyleSheet, View } from "react-native";
import type { PolicySummary } from "../types";
import { ExampleQuestions } from "./ExampleQuestions";
import { HomeHeader } from "./HomeHeader";
import { PolicyPicker } from "./PolicyPicker";

type Props = {
  policies: PolicySummary[];
  policiesFailed: boolean;
  onRetryPolicies: () => void;
  policyId: string | undefined;
  onSelectPolicy: (id: string | undefined) => void;
  onAsk: (question: string) => void;
};

// Shown before the first question.
export function Home({ policies, policiesFailed, onRetryPolicies, policyId, onSelectPolicy, onAsk }: Props) {
  return (
    // Without bouncing, the light background never shows above the dark header.
    <ScrollView bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled">
      <HomeHeader />
      <View style={styles.content}>
        <PolicyPicker
          policies={policies}
          selectedId={policyId}
          onSelect={onSelectPolicy}
          failed={policiesFailed}
          onRetry={onRetryPolicies}
        />
        <ExampleQuestions onAsk={onAsk} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 16, gap: 20 },
});
