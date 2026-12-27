import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ChatHeader } from "./src/components/ChatHeader";
import { Home } from "./src/components/Home";
import { MessageList } from "./src/components/MessageList";
import { QuestionInput } from "./src/components/QuestionInput";
import { colors } from "./src/colors";
import { fontFiles } from "./src/fonts";
import { useChat } from "./src/hooks/useChat";
import { usePolicies } from "./src/hooks/usePolicies";

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  const { messages, policyId, setPolicyId, question, setQuestion, loading, inputError, ask, newChat } = useChat();
  const { policies, failed, reload } = usePolicies();
  const chatting = messages.length > 0;
  const policy = policies.find(({ id }) => id === policyId);

  // If the fonts can't be loaded, the app still works with the system font.
  if (!fontsLoaded && !fontError) return <View style={styles.top} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {/* The areas around the content match its edges: the dark header above, the white input below. */}
      <SafeAreaView style={styles.top} edges={["top"]}>
        <SafeAreaView style={styles.bottom} edges={["bottom"]}>
          <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === "ios" ? "padding" : undefined}>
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
              note={chatting ? "Bilgi amaçlıdır, poliçendeki şartlar geçerlidir." : undefined}
              loading={loading}
              error={inputError}
            />
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  top: { flex: 1, backgroundColor: colors.navy },
  bottom: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1, backgroundColor: colors.background },
  main: { flex: 1 },
});
