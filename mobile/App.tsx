import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import { ChatHeader } from "./src/components/ChatHeader";
import { Home } from "./src/components/Home";
import { MessageList } from "./src/components/MessageList";
import { QuestionInput } from "./src/components/QuestionInput";
import { colors } from "./src/colors";
import { fontFiles } from "./src/fonts";
import { useChat } from "./src/hooks/useChat";
import { usePolicies } from "./src/hooks/usePolicies";

// Keeps the splash screen until the fonts are loaded, so no empty screen appears after it.
void SplashScreen.preventAutoHideAsync();

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  const { messages, policyId, setPolicyId, question, setQuestion, loading, inputError, ask, newChat } = useChat();
  const { policies, failed, reload } = usePolicies();
  const chatting = messages.length > 0;
  const policy = policies.find(({ id }) => id === policyId);

  // If the fonts can't be loaded, the app still works with the system font.
  const ready = fontsLoaded || fontError !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return <View style={styles.top} />;

  return (
    // Without the initial metrics it renders nothing at first: a white screen flashed after the splash screen.
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={styles.top}>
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
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  top: { flex: 1, backgroundColor: colors.navy },
  bottom: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1, backgroundColor: colors.background },
  main: { flex: 1 },
});
