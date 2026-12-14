import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import DateTimeField from "@/components/date-time-field";
import { parseServerDate } from "@/lib/date";
import type { HangoutActivity, HangoutMember } from "@/lib/hangout-types";

type InfoPanelProps = {
  activity: HangoutActivity;
  members: HangoutMember[] | null;
  isMember: boolean;
  isCreator?: boolean;
  joining: boolean;
  requested: boolean;
  onJoin: () => void;
  onRemoveMember?: (memberId: number) => void;
  onCancelHangout?: () => void;
  removingMemberId?: number | null;
  cancelling?: boolean;
  onEditSchedule?: () => void;
  scheduleEditing?: boolean;
  scheduleDraft?: Date | null;
  onScheduleDraftChange?: (value: Date) => void;
  onSaveSchedule?: () => void;
  onCancelScheduleEdit?: () => void;
  savingSchedule?: boolean;
  onLeaveHangout?: () => void;
  leaving?: boolean;
  onReportMember?: (member: HangoutMember) => void;
  reportSummaries?: Record<number, { report_count: number; account_status: string; reasons: { label: string; count: number }[] }>;
  currentUserId?: number | null;
};

function emojiForActivity(type: string) {
  const value = type.toLowerCase();

  if (value.includes("football")) return "⚽";
  if (value.includes("cricket")) return "🏏";
  if (value.includes("sport")) return "🏃";
  if (value.includes("beach")) return "🏖️";
  if (value.includes("coffee")) return "☕";
  if (value.includes("cafe")) return "☕";
  if (value.includes("shopping")) return "🛍️";
  if (value.includes("gaming")) return "🎮";
  if (value.includes("movie")) return "🎬";

  return "✨";
}

function formatDate(dateString: string | null) {
  if (!dateString) {
    return null;
  }

  const date = parseServerDate(dateString);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).slice(0, 2);

  return parts.map((part) => part.charAt(0).toUpperCase()).join("") || "?";
}

export function InfoPanel({
  activity,
  members,
  isMember,
  isCreator = false,
  joining,
  requested,
  onJoin,
  onRemoveMember,
  onCancelHangout,
  removingMemberId = null,
  cancelling = false,
  onEditSchedule,
  scheduleEditing = false,
  scheduleDraft = null,
  onScheduleDraftChange,
  onSaveSchedule,
  onCancelScheduleEdit,
  savingSchedule = false,
  onLeaveHangout,
  leaving = false,
  onReportMember,
  reportSummaries,
  currentUserId,
}: InfoPanelProps) {
  const full = activity.member_count >= activity.max_members;
  const when = formatDate(activity.start_time);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.hero}>
        <Text style={styles.heroEmoji}>
          {emojiForActivity(activity.activity_type)}
        </Text>

        <View style={styles.typeBadge}>
          <Text style={styles.typeBadgeText}>{activity.activity_type}</Text>
        </View>
      </View>

      <Text style={styles.title}>{activity.title}</Text>

      <Text style={styles.description}>
        {activity.description ||
          "Come join this hangout and meet some new people!"}
      </Text>

      {activity.is_planning ? (
        <View style={styles.planningBanner}>
          <Text style={styles.planningBannerText}>
            🗓️ Planning stage — time still to be decided
          </Text>
        </View>
      ) : null}

      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <Text style={styles.infoIcon}>📍</Text>
          <View style={styles.infoContent}>
            <Text style={styles.infoLabel}>LOCATION</Text>
            <Text style={styles.infoValue}>
              {activity.location_name || "Location not finalized"}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <Text style={styles.infoIcon}>🕐</Text>
          <View style={styles.infoContent}>
            <Text style={styles.infoLabel}>WHEN</Text>
            <Text style={styles.infoValue}>
              {when || "Time not decided yet"}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <Text style={styles.infoIcon}>👥</Text>
          <View style={styles.infoContent}>
            <Text style={styles.infoLabel}>PEOPLE</Text>
            <Text style={styles.infoValue}>
              {activity.member_count} / {activity.max_members} members
            </Text>
          </View>
        </View>
      </View>

      <Text style={styles.sectionLabel}>HOSTED BY</Text>

      <View style={styles.hostCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>👤</Text>
        </View>

        <View style={styles.hostInfo}>
          <Text style={styles.hostName}>
            {activity.creator_name || "Hangout creator"}
          </Text>
          <Text style={styles.hostSubtext}>Activity host</Text>
        </View>
      </View>

      {isMember && members ? (
        <>
          <Text style={styles.sectionLabel}>WHO&apos;S IN</Text>

          <View style={styles.membersCard}>
            {members.map((member, index) => (
              <View key={member.id}>
                {index > 0 ? <View style={styles.memberDivider} /> : null}

                <View style={styles.memberRow}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>
                      {initials(member.name)}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>{member.name}</Text>
                    {reportSummaries?.[member.id]?.report_count ? (
                      <Text style={styles.reportBadge}>
                        • {reportSummaries[member.id].report_count} report(s) • {reportSummaries[member.id].reasons?.slice(0,2).map((r:any)=>r.label).join(", ")}
                      </Text>
                    ) : null}
                  </View>

                  {member.is_creator ? (
                    <View style={styles.hostBadge}>
                      <Text style={styles.hostBadgeText}>Host</Text>
                    </View>
                  ) : isCreator && onRemoveMember ? (
                    <TouchableOpacity
                      style={styles.removeButton}
                      onPress={() => onRemoveMember(member.id)}
                      disabled={removingMemberId === member.id}
                      activeOpacity={0.7}
                    >
                      {removingMemberId === member.id ? (
                        <ActivityIndicator size="small" color="#B8434E" />
                      ) : (
                        <Text style={styles.removeButtonText}>Remove</Text>
                      )}
                    </TouchableOpacity>
                  ) : null}
                  {currentUserId && member.id !== currentUserId && onReportMember ? (
                    <TouchableOpacity style={styles.reportButton} onPress={() => onReportMember(member)}>
                      <Text style={styles.reportButtonText}>Report</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {isMember && !isCreator && onLeaveHangout ? (
        <>
          <Text style={styles.sectionLabel}>MEMBERSHIP</Text>

          <TouchableOpacity
            style={styles.leaveButton}
            onPress={onLeaveHangout}
            disabled={leaving}
            activeOpacity={0.8}
          >
            {leaving ? (
              <ActivityIndicator color="#B8434E" />
            ) : (
              <Text style={styles.leaveButtonText}>Leave hangout</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.cancelHint}>
            You can ask the host to join again later. Your chat and album
            contributions stay with the hangout.
          </Text>
        </>
      ) : null}

      {isCreator && (onCancelHangout || onEditSchedule) ? (
        <>
          <Text style={styles.sectionLabel}>HOST CONTROLS</Text>

          {onEditSchedule ? (
            scheduleEditing ? (
              <View style={styles.scheduleEditor}>
                <Text style={styles.scheduleTitle}>
                  When should this hangout happen?
                </Text>

                <DateTimeField
                  value={scheduleDraft}
                  onChange={onScheduleDraftChange ?? (() => {})}
                />

                <View style={styles.scheduleActions}>
                  <TouchableOpacity
                    style={styles.scheduleCancel}
                    onPress={onCancelScheduleEdit}
                    disabled={savingSchedule}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.scheduleCancelText}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.scheduleSave,
                      (!scheduleDraft || savingSchedule) &&
                        styles.scheduleSaveDisabled,
                    ]}
                    onPress={onSaveSchedule}
                    disabled={!scheduleDraft || savingSchedule}
                    activeOpacity={0.85}
                  >
                    {savingSchedule ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.scheduleSaveText}>Save time</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.scheduleButton}
                onPress={onEditSchedule}
                activeOpacity={0.8}
              >
                <Text style={styles.scheduleButtonText}>
                  {activity.is_planning
                    ? "Set a date & time"
                    : "Change date & time"}
                </Text>
              </TouchableOpacity>
            )
          ) : null}

          {onCancelHangout ? (
            <>
              <TouchableOpacity
                style={[
                  styles.cancelButton,
                  onEditSchedule ? styles.cancelButtonSpaced : null,
                ]}
                onPress={onCancelHangout}
                disabled={cancelling}
                activeOpacity={0.8}
              >
                {cancelling ? (
                  <ActivityIndicator color="#B8434E" />
                ) : (
                  <Text style={styles.cancelButtonText}>Cancel hangout</Text>
                )}
              </TouchableOpacity>

              <Text style={styles.cancelHint}>
                This deletes the hangout for everyone — including the chat,
                album and checklist. This cannot be undone.
              </Text>
            </>
          ) : null}
        </>
      ) : null}

      {!isMember ? (
        <>
          <TouchableOpacity
            style={[
              styles.joinButton,
              full || requested ? styles.joinDisabled : null,
            ]}
            onPress={onJoin}
            disabled={full || joining || requested}
          >
            {joining ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.joinText}>
                {requested
                  ? "REQUESTED ✓"
                  : full
                    ? "HANGOUT IS FULL"
                    : "INTERESTED IN JOINING"}
              </Text>
            )}
          </TouchableOpacity>

          <Text style={styles.pendingText}>
            The host will approve your request before you become a member.
          </Text>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 35,
  },

  hero: {
    height: 170,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    alignItems: "center",
    justifyContent: "center",
  },

  heroEmoji: {
    fontSize: 74,
  },

  typeBadge: {
    position: "absolute",
    bottom: 14,
    backgroundColor: "#F5F4F1",
    borderWidth: 1,
    borderColor: "#D6D2CC",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },

  typeBadgeText: {
    color: "#171717",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },

  title: {
    color: "#171717",
    fontSize: 27,
    fontWeight: "800",
    marginTop: 20,
    lineHeight: 33,
  },

  description: {
    color: "#686560",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 10,
  },

  planningBanner: {
    marginTop: 14,
    backgroundColor: "#FBE1E4",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },

  planningBannerText: {
    color: "#B8434E",
    fontSize: 13,
    fontWeight: "700",
  },

  infoCard: {
    marginTop: 20,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: "#E2DFD9",
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 15,
  },

  infoIcon: {
    fontSize: 20,
    width: 34,
  },

  infoContent: {
    flex: 1,
  },

  infoLabel: {
    color: "#9A968F",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },

  infoValue: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 3,
  },

  divider: {
    height: 1,
    backgroundColor: "#EDEBE7",
  },

  sectionLabel: {
    color: "#9A968F",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginTop: 24,
    marginBottom: 10,
  },

  hostCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2DFD9",
  },

  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#F0EFEC",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  avatarText: {
    fontSize: 22,
  },

  hostInfo: {
    flex: 1,
  },

  hostName: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "800",
  },

  hostSubtext: {
    color: "#9A968F",
    fontSize: 12,
    marginTop: 2,
  },

  membersCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#E2DFD9",
  },

  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },

  memberDivider: {
    height: 1,
    backgroundColor: "#EDEBE7",
  },

  memberAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F0EFEC",
    alignItems: "center",
    justifyContent: "center",
  },

  memberAvatarText: {
    color: "#4A4844",
    fontSize: 14,
    fontWeight: "800",
  },

  memberName: {
    flex: 1,
    color: "#171717",
    fontSize: 15,
    fontWeight: "700",
  },

  hostBadge: {
    backgroundColor: "#FBE1E4",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },

  hostBadgeText: {
    color: "#B8434E",
    fontSize: 11,
    fontWeight: "800",
  },

  removeButton: {
    minWidth: 66,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E9C7CB",
    backgroundColor: "#FBE1E4",
    alignItems: "center",
    justifyContent: "center",
  },

  removeButtonText: {
    color: "#B8434E",
    fontSize: 12,
    fontWeight: "800",
  },

  leaveButton: {
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E9C7CB",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },

  leaveButtonText: {
    color: "#B8434E",
    fontSize: 14,
    fontWeight: "800",
  },

  scheduleButton: {
    height: 50,
    borderRadius: 16,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },

  scheduleButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  scheduleEditor: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    padding: 14,
    gap: 12,
  },

  scheduleTitle: {
    color: "#171717",
    fontSize: 14,
    fontWeight: "800",
  },

  scheduleActions: {
    flexDirection: "row",
    gap: 10,
  },

  scheduleCancel: {
    flex: 1,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    alignItems: "center",
    justifyContent: "center",
  },

  scheduleCancelText: {
    color: "#171717",
    fontSize: 13,
    fontWeight: "700",
  },

  scheduleSave: {
    flex: 1,
    height: 44,
    borderRadius: 13,
    backgroundColor: "#E85D68",
    alignItems: "center",
    justifyContent: "center",
  },

  scheduleSaveDisabled: {
    opacity: 0.5,
  },

  scheduleSaveText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },

  cancelButton: {
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E9C7CB",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },

  cancelButtonSpaced: {
    marginTop: 10,
  },

  cancelButtonText: {
    color: "#B8434E",
    fontSize: 14,
    fontWeight: "800",
  },

  cancelHint: {
    color: "#9A968F",
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 10,
    paddingHorizontal: 20,
  },

  joinButton: {
    marginTop: 28,
    height: 56,
    borderRadius: 18,
    backgroundColor: "#E85D68",
    alignItems: "center",
    justifyContent: "center",
  },

  joinDisabled: {
    backgroundColor: "#D8D5CF",
  },

  joinText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 0.5,
  },

  pendingText: {
    color: "#9A968F",
    fontSize: 11,
    textAlign: "center",
    lineHeight: 17,
    marginTop: 10,
    paddingHorizontal: 20,
  },

  reportButton: {
    backgroundColor: "#FEF3F2",
    borderWidth: 1,
    borderColor: "#FECDCA",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginLeft: 8,
  },
  reportButtonText: { color: "#D92D20", fontSize: 12, fontWeight: "700" },
  reportBadge: { color: "#B54708", fontSize: 11, marginTop: 4, lineHeight: 16 },
});
