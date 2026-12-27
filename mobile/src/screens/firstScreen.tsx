import { KeyboardAvoidingView, StyleSheet, View } from "react-native";
import { SafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import { colors } from "../colors";
import { ChatHeader } from "../components/ChatHeader";
import { Home } from "../components/Home";
import { MessageList } from "../components/MessageList";
import { QuestionInput } from "../components/QuestionInput";
import { useAndroidBack } from "../hooks/useAndroidBack";
import { useChat } from "../hooks/useChat";
import { usePolicies } from "../hooks/usePolicies";

// The app's only screen: Home before the first question, the conversation after it.
export function FirstScreen() {
  const { messages, policyId, setPolicyId, question, setQuestion, loading, inputError, ask, newChat } = useChat();
  const { policies, failed, reload } = usePolicies();
  const chatting = messages.length > 0;
  const policy = policies.find(({ id }) => id === policyId);

  // Like the back button in ChatHeader, which is also disabled while an answer arrives.
  useAndroidBack(chatting, () => {
    if (!loading) newChat();
  });

  return (
    // The areas around the content match its edges: the dark header above, the white input below.
    <SafeAreaView style={styles.top} edges={["top"]}>
      <SafeAreaView style={styles.bottom} edges={["bottom"]}>
        {/* Android needs the padding too: the app draws behind the keyboard there, which covered the input.
            The offset is the space above this view, which it doesn't know about. */}
        <KeyboardAvoidingView
          style={styles.content}
          behavior="padding"
          keyboardVerticalOffset={initialWindowMetrics?.insets.top ?? 0}
        >
          {chatting ? (
            <>
              <ChatHeader subtitle={policy?.title ?? "Poliçesiz, genel şartlar"} disabled={loading} onNewChat={newChat} />
              <View style={styles.main}>
                <MessageList messages={messages} />
              </View>
            </>
          ) : (
            <View style={styles.main}>
              <Home
                policies={policies}
                policiesFailed={failed}
                onRetryPolicies={reload}
                policyId={policyId}
                onSelectPolicy={setPolicyId}
                onAsk={ask}
              />
            </View>
          )}
          <QuestionInput
            value={question}
            onChange={setQuestion}
            onSubmit={() => ask(question)}
            placeholder={chatting ? "Takip sorusu sor" : "Örn: Deprem hasarı kaskoya dahil mi?"}
            note={
              chatting
                ? "Bilgi amaçlıdır, poliçendeki şartlar geçerlidir. Kişisel bilgi yazma."
                : "Kişisel bilgi yazma: sorular Google Gemini'ye gönderilir."
            }
            loading={loading}
            error={inputError}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flex: 1, backgroundColor: colors.navy },
  bottom: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1, backgroundColor: colors.background },
  main: { flex: 1 },
});
