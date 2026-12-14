import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { parseServerDate } from "@/lib/date";
import type {
  HangoutActivity,
  HangoutMember,
  MembersResponse,
} from "@/lib/hangout-types";
import { ChatPanel } from "@/components/hangout/chat-panel";
import { AlbumPanel } from "@/components/hangout/album-panel";
import { ChecklistPanel } from "@/components/hangout/checklist-panel";
import { InfoPanel } from "@/components/hangout/info-panel";

type Membership = "loading" | "member" | "guest";
type TabKey = "chat" | "album" | "checklist" | "info";

const MEMBER_TABS: { key: TabKey; label: string }[] = [
  { key: "chat", label: "Chat" },
  { key: "album", label: "Album" },
  { key: "checklist", label: "Checklist" },
  { key: "info", label: "Info" },
];

export default function ActivityDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token, user } = useAuth();

  const activityId = Number(id);

  const [activity, setActivity] = useState<HangoutActivity | null>(null);
  const [members, setMembers] = useState<HangoutMember[] | null>(null);
  const [isCreator, setIsCreator] = useState(false);
  const [membership, setMembership] = useState<Membership>("loading");
  const [activeTab, setActiveTab] = useState<TabKey>("chat");
  const [reportTarget, setReportTarget] = useState<{ id: number; name: string } | null>(null);
  const [reportReason, setReportReason] = useState("unsafe");
  const [reportDetails, setReportDetails] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSummaries, setReportSummaries] = useState<Record<number, any>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const [requested, setRequested] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [scheduleEditing, setScheduleEditing] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<Date | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const loadMembers = useCallback(async () => {
    if (!token || !activityId) {
      setMembership("guest");
      return;
    }

    try {
      const data = await apiFetch<MembersResponse>(
        `/activities/${activityId}/members`
      );

      setMembers(data.members);
      setIsCreator(data.is_creator);
      setMembership("member");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 401)) {
        setMembership("guest");
        return;
      }

      setMembership("guest");
    }
  }, [activityId, token]);

  const loadReportSummaries = useCallback(async () => {
    if (!token || !members?.length) {
      return;
    }

    const entries = await Promise.all(
      members
        .filter((member) => member.id !== user?.id)
        .map(async (member) => {
          try {
            const data = await apiFetch<any>(`/reports/user/${member.id}`);
            return [member.id, data] as const;
          } catch {
            return null;
          }
        })
    );

    const next: Record<number, any> = {};
    for (const entry of entries) {
      if (entry) next[entry[0]] = entry[1];
    }
    setReportSummaries(next);
  }, [token, members, user?.id]);

  useEffect(() => {
    if (membership === "member") {
      void loadReportSummaries();
    }
  }, [membership, loadReportSummaries]);

  const load = useCallback(async () => {
    if (!activityId) {
      return;
    }

    try {
      setLoading(true);
      setError("");

      const data = await apiFetch<HangoutActivity>(
        `/activities/${activityId}`,
        { auth: false }
      );

      setActivity(data);
      await loadMembers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load this hangout."
      );
      setMembership("guest");
    } finally {
      setLoading(false);
    }
  }, [activityId, loadMembers]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (membership === "member") {
      setActiveTab((current) => (current === "info" ? "chat" : current));
    }
  }, [membership]);

  async function join() {
    if (!activity || joining || requested) {
      return;
    }

    if (!token) {
      Alert.alert(
        "Sign in required",
        "Please sign in from the Home tab to join a hangout."
      );
      return;
    }

    setJoining(true);

    try {
      await apiFetch(`/activities/${activity.id}/interest`, {
        method: "POST",
      });

      setRequested(true);

      Alert.alert(
        "Request sent! 🎉",
        "Your request has been sent to the hangout creator."
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        Alert.alert("Session expired", "Please sign in again.");
        return;
      }

      Alert.alert(
        "Couldn't join",
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setJoining(false);
    }
  }

  async function removeMember(memberId: number) {
    if (!activity || removingId !== null) {
      return;
    }

    setRemovingId(memberId);

    try {
      await apiFetch(`/activities/${activity.id}/members/${memberId}`, {
        method: "DELETE",
      });

      setMembers((current) =>
        current ? current.filter((member) => member.id !== memberId) : current
      );
      setActivity((current) =>
        current
          ? { ...current, member_count: Math.max(0, current.member_count - 1) }
          : current
      );
    } catch (err) {
      Alert.alert(
        "Couldn't remove member",
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setRemovingId(null);
    }
  }

  async function cancelHangout() {
    if (!activity || cancelling) {
      return;
    }

    setCancelling(true);

    try {
      await apiFetch(`/activities/${activity.id}`, { method: "DELETE" });
      router.replace("/my-hangouts");
    } catch (err) {
      setCancelling(false);

      Alert.alert(
        "Couldn't cancel hangout",
        err instanceof Error ? err.message : "Something went wrong."
      );
    }
  }

  function confirmCancelHangout() {
    Alert.alert(
      "Cancel this hangout?",
      "This permanently deletes the hangout for everyone, including the chat, album and checklist. This cannot be undone.",
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel hangout", style: "destructive", onPress: cancelHangout },
      ]
    );
  }

  function openScheduleEditor() {
    if (!activity) {
      return;
    }

    setScheduleDraft(
      activity.start_time ? parseServerDate(activity.start_time) : null
    );
    setScheduleEditing(true);
  }

  async function submitReport(): Promise<void> {
    if (!token || !reportTarget) return;
    try {
      setReportSubmitting(true);
      const res = await apiFetch<{ message: string }>("/reports/", {
        method: "POST",
        token,
        body: {
          reported_user_id: reportTarget.id,
          reason: reportReason,
          details: reportDetails.trim() || undefined,
          activity_id: activityId,
        },
      });
      Alert.alert("Report submitted", res.message || "Thank you. Reports are reviewed and can lead to suspension/ban.");
      setReportTarget(null);
      setReportDetails("");
      setReportReason("unsafe");
      await loadMembers();
    } catch (err) {
      Alert.alert("Could not submit report", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setReportSubmitting(false);
    }
  }

    async function saveSchedule() {
    if (!activity || !scheduleDraft || savingSchedule) {
      return;
    }

    setSavingSchedule(true);

    try {
      const result = await apiFetch<{
        activity: {
          id: number;
          start_time: string;
          is_planning: boolean;
        };
      }>(`/activities/${activity.id}/schedule`, {
        method: "PATCH",
        body: { start_time: scheduleDraft.toISOString() },
      });

      setActivity((current) =>
        current
          ? {
              ...current,
              start_time: result.activity.start_time,
              is_planning: result.activity.is_planning,
            }
          : current
      );
      setScheduleEditing(false);
      setScheduleDraft(null);

      Alert.alert(
        "Time saved",
        "Everyone in the hangout will see the new time."
      );
    } catch (err) {
      Alert.alert(
        "Couldn't save the time",
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setSavingSchedule(false);
    }
  }

  function cancelScheduleEditor() {
    setScheduleEditing(false);
    setScheduleDraft(null);
  }

  async function leaveHangout() {
    if (!activity || leaving) {
      return;
    }

    setLeaving(true);

    try {
      await apiFetch(`/activities/${activity.id}/leave`, {
        method: "DELETE",
      });
      router.replace("/my-hangouts");
    } catch (err) {
      setLeaving(false);

      Alert.alert(
        "Couldn't leave hangout",
        err instanceof Error ? err.message : "Something went wrong."
      );
    }
  }

  function confirmLeaveHangout() {
    Alert.alert(
      "Leave this hangout?",
      "You'll stop seeing the group chat and album, and the host may need to approve you again.",
      [
        { text: "Stay", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: leaveHangout },
      ]
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#E85D68" />
          <Text style={styles.loadingText}>Loading hangout...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !activity) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.errorEmoji}>😕</Text>
          <Text style={styles.errorTitle}>Hangout not found</Text>
          <Text style={styles.errorText}>
            {error || "This activity doesn't exist."}
          </Text>

          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const isMember = membership === "member";

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backCircle}
          onPress={() => router.back()}
        >
          <Text style={styles.backArrow}>‹</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {activity.title}
        </Text>

        <View style={styles.headerSpacer} />
      </View>

      {isMember ? (
        <View style={styles.tabBar}>
          {MEMBER_TABS.map((tab) => {
            const active = activeTab === tab.key;

            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tab, active ? styles.tabActive : null]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text
                  style={[styles.tabText, active ? styles.tabTextActive : null]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      <View style={styles.content}>
        {!isMember ? (
          <InfoPanel
            activity={activity}
            members={members}
            isMember={false}
            joining={joining}
            requested={requested}
            onJoin={join}
            onReportMember={(m) => setReportTarget({id: m.id, name: m.name})}
            reportSummaries={reportSummaries}
            currentUserId={user?.id ?? null}
          />
        ) : activeTab === "chat" ? (
          <ChatPanel activityId={activity.id} />
        ) : activeTab === "album" ? (
          <AlbumPanel activityId={activity.id} />
        ) : activeTab === "checklist" ? (
          <ChecklistPanel activityId={activity.id} isCreator={isCreator} />
        ) : (
          <InfoPanel
            activity={activity}
            members={members}
            isMember
            isCreator={isCreator}
            joining={false}
            requested={false}
            onJoin={() => {}}
            onRemoveMember={removeMember}
            onCancelHangout={confirmCancelHangout}
            removingMemberId={removingId}
            cancelling={cancelling}
            onEditSchedule={openScheduleEditor}
            scheduleEditing={scheduleEditing}
            scheduleDraft={scheduleDraft}
            onScheduleDraftChange={setScheduleDraft}
            onSaveSchedule={saveSchedule}
            onCancelScheduleEdit={cancelScheduleEditor}
            savingSchedule={savingSchedule}
            onLeaveHangout={confirmLeaveHangout}
            leaving={leaving}
            onReportMember={(m) => setReportTarget({ id: m.id, name: m.name })}
            reportSummaries={reportSummaries}
            currentUserId={user?.id ?? null}
          />
        )}
      </View>
      <Modal visible={!!reportTarget} transparent animationType="slide" onRequestClose={() => setReportTarget(null)}>
        <View style={{ flex:1, backgroundColor:"rgba(0,0,0,0.35)", justifyContent:"flex-end" }}>
          <View style={{ backgroundColor:"#fff", padding:20, borderTopLeftRadius:20, borderTopRightRadius:20, maxHeight:"88%" }}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={{ fontSize:18, fontWeight:"800", color:"#101828", marginBottom:6 }}>Report {reportTarget?.name}</Text>
            <Text style={{ color:"#667085", marginBottom:12, lineHeight:20 }}>Reports are visible on the reported account and to people who shared a hangout. After 3 reports an account may be suspended; after 5 it may be banned.</Text>
            {[
              ["harassment","Harassment/bullying"],["unsafe","Unsafe behaviour"],["inappropriate","Inappropriate/sexual content"],
              ["spam","Spam/scam"],["fake_profile","Fake profile"],["underage","Appears under 18"],["threats","Threats/violence"],["other","Other"]
            ].map(([v,l]) => (
              <TouchableOpacity key={v} onPress={() => setReportReason(v)} style={{ paddingVertical:10, flexDirection:"row", alignItems:"center" }}>
                <View style={{ width:18,height:18,borderRadius:9,borderWidth:2,borderColor:"#1F6F78", marginRight:10, backgroundColor: reportReason===v?"#1F6F78":"#fff" }} />
                <Text style={{ color:"#344054" }}>{l}</Text>
              </TouchableOpacity>
            ))}
            <TextInput placeholder="Details (optional)" value={reportDetails} onChangeText={setReportDetails} style={{ borderWidth:1,borderColor:"#DCE3EA",borderRadius:12,padding:12,marginTop:8,minHeight:70,textAlignVertical:"top" }} multiline />
            <TouchableOpacity onPress={submitReport} disabled={reportSubmitting} style={{ backgroundColor:"#D92D20", padding:14, borderRadius:12, alignItems:"center", marginTop:14 }}>
              <Text style={{ color:"#fff", fontWeight:"700" }}>{reportSubmitting ? "Submitting..." : "Submit report"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setReportTarget(null)} style={{ padding:14, alignItems:"center" }}>
              <Text style={{ color:"#667085", fontWeight:"600" }}>Cancel</Text>
            </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F6F3",
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 30,
  },

  loadingText: {
    color: "#686560",
    marginTop: 15,
    fontSize: 16,
  },

  errorEmoji: {
    fontSize: 55,
    marginBottom: 15,
  },

  errorTitle: {
    color: "#171717",
    fontSize: 24,
    fontWeight: "800",
  },

  errorText: {
    color: "#686560",
    fontSize: 14,
    textAlign: "center",
    marginTop: 8,
  },

  header: {
    height: 60,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    gap: 10,
  },

  backCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    alignItems: "center",
    justifyContent: "center",
  },

  backArrow: {
    color: "#171717",
    fontSize: 30,
    lineHeight: 32,
    marginTop: -3,
  },

  headerTitle: {
    flex: 1,
    color: "#171717",
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },

  headerSpacer: {
    width: 42,
  },

  tabBar: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },

  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    alignItems: "center",
  },

  tabActive: {
    backgroundColor: "#171717",
    borderColor: "#171717",
  },

  tabText: {
    color: "#686560",
    fontSize: 13,
    fontWeight: "700",
  },

  tabTextActive: {
    color: "#FFFFFF",
  },

  content: {
    flex: 1,
    borderTopWidth: 1,
    borderTopColor: "#EDEBE7",
  },

  backButton: {
    marginTop: 25,
    paddingHorizontal: 25,
    paddingVertical: 13,
    borderRadius: 15,
    backgroundColor: "#E85D68",
  },

  backButtonText: {
    color: "#FFFFFF",
    fontWeight: "900",
  },
});
