import { useLayoutEffect, useRef } from "react";
import { ScrollView, StyleSheet } from "react-native";
import type { ChatMessage } from "../types";
import { AssistantMessage } from "./AssistantMessage";
import { EmptyChat } from "./EmptyChat";
import { UserMessage } from "./UserMessage";

type Props = {
  messages: ChatMessage[];
  hasPolicy: boolean;
};

export function MessageList({ messages, hasPolicy }: Props) {
  const scrollRef = useRef<ScrollView>(null);
  // Off once the user opens or closes a source, so the list doesn't jump away from what they're reading.
  // On again with the next question.
  const followNewest = useRef(true);
  useLayoutEffect(() => {
    followNewest.current = true;
  }, [messages.length]);

  const stopFollowing = () => {
    followNewest.current = false;
  };

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.content}
      // Keep the newest message in view while the answer streams in.
      onContentSizeChange={() => {
        if (followNewest.current) scrollRef.current?.scrollToEnd({ animated: true });
      }}
      keyboardShouldPersistTaps="handled"
    >
      {messages.length === 0 && <EmptyChat hasPolicy={hasPolicy} />}
      {messages.map((message) =>
        message.role === "user" ? (
          <UserMessage key={message.id} content={message.content} />
        ) : (
          <AssistantMessage key={message.id} message={message} onToggleSource={stopFollowing} />
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 12 },
});
