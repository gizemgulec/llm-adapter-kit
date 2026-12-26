import { KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ChatHeader } from "./src/components/ChatHeader";
import { MessageList } from "./src/components/MessageList";
import { QuestionInput } from "./src/components/QuestionInput";
import { colors } from "./src/colors";
import { useChat } from "./src/hooks/useChat";

export default function App() {
  const { messages, question, setQuestion, loading, inputError, ask, newChat } = useChat();
  const hasMessages = messages.length > 0;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ChatHeader showNewChat={hasMessages} disabled={loading} onNewChat={newChat} />
          <MessageList messages={messages} />
          <QuestionInput
            value={question}
            onChange={setQuestion}
            onSubmit={ask}
            placeholder={hasMessages ? "Bir soru daha sor…" : "Örn: Deprem hasarı kaskoya dahil mi?"}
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
