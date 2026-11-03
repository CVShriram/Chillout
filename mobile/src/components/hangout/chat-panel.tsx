import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { parseServerDate } from "@/lib/date";
import type { ChatMessage, Poll } from "@/lib/hangout-types";

const POLL_INTERVAL_MS = 4000;

type ChatPanelProps = {
  activityId: number;
};

function formatTime(value: string) {
  const date = parseServerDate(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

type PollCardProps = {
  poll: Poll;
  voting: boolean;
  onVote: (poll: Poll, optionId: number) => void;
};

function PollCard({ poll, voting, onVote }: PollCardProps) {
  const total = Math.max(poll.total_votes, 1);

  return (
    <View style={styles.pollCard}>
      <Text style={styles.pollQuestion}>{poll.question}</Text>

      {poll.options.map((option) => (
        <TouchableOpacity
          key={option.id}
          style={[
            styles.pollOption,
            option.voted_by_me ? styles.pollOptionSelected : null,
          ]}
          onPress={() => onVote(poll, option.id)}
          disabled={voting}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.pollBar,
              { width: `${Math.round((option.votes / total) * 100)}%` },
            ]}
          />

          <View style={styles.pollOptionContent}>
            <Text
              style={[
                styles.pollOptionLabel,
                option.voted_by_me ? styles.pollOptionLabelSelected : null,
              ]}
              numberOfLines={2}
            >
              {option.voted_by_me ? "✓ " : ""}
              {option.label}
            </Text>

            <Text style={styles.pollOptionVotes}>{option.votes}</Text>
          </View>
        </TouchableOpacity>
      ))}

      <Text style={styles.pollMeta}>
        {poll.total_votes} {poll.total_votes === 1 ? "vote" : "votes"}
      </Text>
    </View>
  );
}

export function ChatPanel({ activityId }: ChatPanelProps) {
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [composingPoll, setComposingPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [votingId, setVotingId] = useState<number | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const lastIdRef = useRef(0);
  const busyRef = useRef(false);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const applyMessages = useCallback(
    (incoming: ChatMessage[]) => {
      if (incoming.length === 0) {
        return;
      }

      setMessages((current) => {
        const known = new Set(current.map((message) => message.id));
        const merged = [...current];

        for (const message of incoming) {
          if (!known.has(message.id)) {
            merged.push(message);
          } else {
            const index = merged.findIndex((item) => item.id === message.id);

            if (index >= 0) {
              merged[index] = message;
            }
          }
        }

        return merged.sort((a, b) => a.id - b.id);
      });

      const highest = incoming.reduce(
        (max, message) => (message.id > max ? message.id : max),
        lastIdRef.current
      );

      lastIdRef.current = highest;
      scrollToEnd();
    },
    [scrollToEnd]
  );

  const loadInitial = useCallback(async () => {
    try {
      setError("");

      const data = await apiFetch<ChatMessage[]>(
        `/activities/${activityId}/messages`
      );

      lastIdRef.current = data.reduce(
        (max, message) => (message.id > max ? message.id : max),
        0
      );

      setMessages(data);
      scrollToEnd();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chat.");
    } finally {
      setLoading(false);
    }
  }, [activityId, scrollToEnd]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (busyRef.current) {
        return;
      }

      busyRef.current = true;

      try {
        const data = await apiFetch<ChatMessage[]>(
          `/activities/${activityId}/messages?after=${lastIdRef.current}`
        );

        applyMessages(data);
      } catch {
        // Ignore transient polling errors; the next tick retries.
      } finally {
        busyRef.current = false;
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [activityId, applyMessages]);

  async function sendMessage() {
    const body = input.trim();

    if (!body || sending) {
      return;
    }

    setSending(true);

    try {
      const created = await apiFetch<ChatMessage>(
        `/activities/${activityId}/messages`,
        { method: "POST", body: { body } }
      );

      setInput("");
      applyMessages([{ ...created, user_name: user?.name ?? "You" }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  }

  function resetPollComposer() {
    setComposingPoll(false);
    setPollQuestion("");
    setPollOptions(["", ""]);
  }

  function updatePollOption(index: number, value: string) {
    setPollOptions((current) =>
      current.map((option, i) => (i === index ? value : option))
    );
  }

  async function createPoll() {
    const question = pollQuestion.trim();
    const options = pollOptions.map((option) => option.trim()).filter(Boolean);

    if (!question || options.length < 2 || creatingPoll) {
      return;
    }

    setCreatingPoll(true);

    try {
      const created = await apiFetch<ChatMessage>(
        `/activities/${activityId}/polls`,
        { method: "POST", body: { question, options } }
      );

      resetPollComposer();
      applyMessages([{ ...created, user_name: user?.name ?? "You" }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create poll.");
    } finally {
      setCreatingPoll(false);
    }
  }

  async function vote(poll: Poll, optionId: number) {
    if (votingId !== null) {
      return;
    }

    // Optimistic single-choice toggle.
    setVotingId(poll.id);

    try {
      const updated = await apiFetch<Poll>(
        `/activities/${activityId}/polls/${poll.id}/vote`,
        { method: "POST", body: { option_id: optionId } }
      );

      setMessages((current) =>
        current.map((message) =>
          message.poll && message.poll.id === poll.id
            ? { ...message, poll: updated }
            : message
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not vote.");
    } finally {
      setVotingId(null);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#E85D68" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {messages.length === 0 && !error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyMark}>💬</Text>
            <Text style={styles.emptyTitle}>No messages yet</Text>
            <Text style={styles.emptyText}>
              Say hello, or start a poll to plan together.
            </Text>
          </View>
        ) : null}

        {messages.map((message) => {
          const mine = message.user_id === user?.id;

          return (
            <View
              key={message.id}
              style={[
                styles.messageRow,
                mine ? styles.messageRowMine : null,
              ]}
            >
              {!mine ? (
                <Text style={styles.author}>{message.user_name}</Text>
              ) : null}

              {message.kind === "poll" && message.poll ? (
                <PollCard
                  poll={message.poll}
                  voting={votingId === message.poll.id}
                  onVote={vote}
                />
              ) : (
                <View
                  style={[
                    styles.bubble,
                    mine ? styles.bubbleMine : styles.bubbleOther,
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      mine ? styles.bubbleTextMine : null,
                    ]}
                  >
                    {message.body}
                  </Text>
                </View>
              )}

              <Text style={styles.time}>{formatTime(message.created_at)}</Text>
            </View>
          );
        })}
      </ScrollView>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {composingPoll ? (
        <View style={styles.pollComposer}>
          <Text style={styles.pollComposerTitle}>New poll</Text>

          <TextInput
            style={styles.pollComposerInput}
            placeholder="Ask a question"
            placeholderTextColor="#9A968F"
            value={pollQuestion}
            onChangeText={setPollQuestion}
          />

          {pollOptions.map((option, index) => (
            <TextInput
              key={index}
              style={styles.pollComposerInput}
              placeholder={`Option ${index + 1}`}
              placeholderTextColor="#9A968F"
              value={option}
              onChangeText={(value) => updatePollOption(index, value)}
            />
          ))}

          {pollOptions.length < 5 ? (
            <TouchableOpacity
              onPress={() => setPollOptions((current) => [...current, ""])}
            >
              <Text style={styles.addOption}>+ Add option</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.pollComposerActions}>
            <TouchableOpacity
              style={styles.pollCancel}
              onPress={resetPollComposer}
            >
              <Text style={styles.pollCancelText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.pollCreate}
              onPress={createPoll}
              disabled={creatingPoll}
            >
              {creatingPoll ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.pollCreateText}>Create poll</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.composer}>
          <TouchableOpacity
            style={styles.pollToggle}
            onPress={() => setComposingPoll(true)}
          >
            <Text style={styles.pollToggleText}>📊</Text>
          </TouchableOpacity>

          <TextInput
            style={styles.input}
            placeholder="Message the group"
            placeholderTextColor="#9A968F"
            value={input}
            onChangeText={setInput}
            multiline
          />

          <TouchableOpacity
            style={[styles.send, !input.trim() ? styles.sendDisabled : null]}
            onPress={sendMessage}
            disabled={!input.trim() || sending}
          >
            {sending ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.sendText}>↑</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  list: {
    flex: 1,
  },

  listContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 12,
  },

  empty: {
    alignItems: "center",
    paddingTop: 60,
    paddingHorizontal: 30,
  },

  emptyMark: {
    fontSize: 34,
    marginBottom: 10,
  },

  emptyTitle: {
    color: "#171717",
    fontSize: 18,
    fontWeight: "800",
  },

  emptyText: {
    color: "#6D6A66",
    fontSize: 14,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },

  messageRow: {
    maxWidth: "85%",
    alignSelf: "flex-start",
    gap: 3,
  },

  messageRowMine: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },

  author: {
    color: "#9A968F",
    fontSize: 11,
    fontWeight: "700",
    marginLeft: 4,
  },

  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },

  bubbleMine: {
    backgroundColor: "#E85D68",
    borderBottomRightRadius: 5,
  },

  bubbleOther: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    borderBottomLeftRadius: 5,
  },

  bubbleText: {
    color: "#171717",
    fontSize: 15,
    lineHeight: 21,
  },

  bubbleTextMine: {
    color: "#FFFFFF",
  },

  time: {
    color: "#B4B0A8",
    fontSize: 10,
    marginHorizontal: 4,
  },

  pollCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    padding: 14,
    width: 260,
    gap: 8,
  },

  pollQuestion: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 2,
  },

  pollOption: {
    borderRadius: 12,
    backgroundColor: "#F5F4F1",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    overflow: "hidden",
  },

  pollOptionSelected: {
    borderColor: "#E85D68",
  },

  pollBar: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: "#FBE1E4",
  },

  pollOptionContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },

  pollOptionLabel: {
    flex: 1,
    color: "#171717",
    fontSize: 14,
    fontWeight: "600",
  },

  pollOptionLabelSelected: {
    fontWeight: "800",
  },

  pollOptionVotes: {
    color: "#686560",
    fontSize: 13,
    fontWeight: "700",
  },

  pollMeta: {
    color: "#9A968F",
    fontSize: 11,
    marginTop: 2,
  },

  error: {
    color: "#C94E5B",
    fontSize: 12,
    textAlign: "center",
    paddingHorizontal: 16,
    paddingBottom: 6,
  },

  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
  },

  pollToggle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#F0EFEC",
    alignItems: "center",
    justifyContent: "center",
  },

  pollToggleText: {
    fontSize: 18,
  },

  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 21,
    backgroundColor: "#F0EFEC",
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    color: "#171717",
    fontSize: 15,
  },

  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#E85D68",
    alignItems: "center",
    justifyContent: "center",
  },

  sendDisabled: {
    backgroundColor: "#E3B8BC",
  },

  sendText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900",
    marginTop: -2,
  },

  pollComposer: {
    borderTopWidth: 1,
    borderTopColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 8,
  },

  pollComposerTitle: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "800",
  },

  pollComposerInput: {
    borderRadius: 12,
    backgroundColor: "#F0EFEC",
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: "#171717",
    fontSize: 14,
  },

  addOption: {
    color: "#E85D68",
    fontSize: 13,
    fontWeight: "700",
    paddingVertical: 4,
  },

  pollComposerActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 4,
  },

  pollCancel: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#F0EFEC",
  },

  pollCancelText: {
    color: "#686560",
    fontSize: 13,
    fontWeight: "700",
  },

  pollCreate: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#E85D68",
  },

  pollCreateText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
});
