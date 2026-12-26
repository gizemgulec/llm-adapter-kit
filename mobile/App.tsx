import { KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ChatHeader } from "./src/components/ChatHeader";
import { MessageList } from "./src/components/MessageList";
import { PolicyPicker } from "./src/components/PolicyPicker";
import { QuestionInput } from "./src/components/QuestionInput";
import { colors } from "./src/colors";
import { useChat } from "./src/hooks/useChat";
import { usePolicies } from "./src/hooks/usePolicies";

export default function App() {
  const { messages, policyId, selectPolicy, question, setQuestion, loading, inputError, ask, newChat } = useChat();
  const { policies, failed, reload } = usePolicies();
  const hasMessages = messages.length > 0;
  const hasPolicy = policyId !== undefined;
  const example = hasPolicy ? "Örn: Poliçem ne zaman bitiyor?" : "Örn: Deprem hasarı kaskoya dahil mi?";

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ChatHeader showNewChat={hasMessages} disabled={loading} onNewChat={newChat} />
          <PolicyPicker
            policies={policies}
            selectedId={policyId}
            onSelect={selectPolicy}
            disabled={loading}
            failed={failed}
            onRetry={reload}
          />
          <MessageList messages={messages} hasPolicy={hasPolicy} />
          <QuestionInput
            value={question}
            onChange={setQuestion}
            onSubmit={ask}
            placeholder={hasMessages ? "Bir soru daha sor…" : example}
            loading={loading}
            error={inputError}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
});
