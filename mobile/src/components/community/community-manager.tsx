import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { apiFetch } from "@/lib/api";
import type {
  Community,
  CommunityMember,
  CommunityMembersResponse,
} from "@/lib/hangout-types";

type Props = {
  community: Community;
  visible: boolean;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
  onDeleted: () => void;
};

export function CommunityManager({
  community,
  visible,
  onClose,
  onChanged,
  onDeleted,
}: Props) {
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);

  const [name, setName] = useState(community.name);
  const [description, setDescription] = useState(community.description ?? "");
  const [city, setCity] = useState(community.city ?? "");

  const load = useCallback(async () => {
    setLoading(true);

    try {
      const data = await apiFetch<CommunityMembersResponse>(
        `/communities/${community.id}/members`
      );

      setMembers(data.members);
    } catch (err) {
      Alert.alert(
        "Could not load members",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [community.id]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    setName(community.name);
    setDescription(community.description ?? "");
    setCity(community.city ?? "");
    void load();
  }, [visible, community.name, community.description, community.city, load]);

  async function runAction(
    path: string,
    method: "POST" | "DELETE",
    message: string
  ) {
    if (working) {
      return;
    }

    setWorking(true);

    try {
      await apiFetch(path, { method });
      await Promise.all([load(), onChanged()]);
      Alert.alert("Done", message);
    } catch (err) {
      Alert.alert(
        "Could not update community",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setWorking(false);
    }
  }

  function confirmRemove(member: CommunityMember) {
    Alert.alert(
      "Remove member",
      `Remove ${member.name} from this community?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () =>
            void runAction(
              `/communities/${community.id}/members/${member.id}`,
              "DELETE",
              `${member.name} was removed.`
            ),
        },
      ]
    );
  }

  async function saveDetails() {
    if (!name.trim()) {
      Alert.alert("Missing name", "Give your community a name.");
      return;
    }

    setWorking(true);

    try {
      await apiFetch(`/communities/${community.id}`, {
        method: "PATCH",
        body: {
          name: name.trim(),
          description: description.trim(),
          city: city.trim(),
        },
      });

      await onChanged();
      Alert.alert("Saved", "Community details updated.");
    } catch (err) {
      Alert.alert(
        "Could not save",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setWorking(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      "Delete community",
      `Delete ${community.name} and its whole feed? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setWorking(true);

            void (async () => {
              try {
                await apiFetch(`/communities/${community.id}`, {
                  method: "DELETE",
                });

                onClose();
                onDeleted();
              } catch (err) {
                Alert.alert(
                  "Could not delete",
                  err instanceof Error ? err.message : "Please try again."
                );
                setWorking(false);
              }
            })();
          },
        },
      ]
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="pageSheet"
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Manage community</Text>
          <TouchableOpacity onPress={onClose} activeOpacity={0.7}>
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.sectionTitle}>Members</Text>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color="#171717" />
            </View>
          ) : (
            members.map((member) => (
              <View key={member.id} style={styles.memberRow}>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{member.name}</Text>
                  <Text style={styles.memberRole}>
                    {member.is_creator
                      ? "Owner"
                      : member.role === "admin"
                        ? "Admin"
                        : "Member"}
                  </Text>
                </View>

                {member.is_creator ? null : (
                  <View style={styles.memberActions}>
                    <TouchableOpacity
                      disabled={working}
                      onPress={() =>
                        void runAction(
                          `/communities/${community.id}/admins/${member.id}`,
                          member.role === "admin" ? "DELETE" : "POST",
                          member.role === "admin"
                            ? `${member.name} is now a member.`
                            : `${member.name} is now an admin.`
                        )
                      }
                      activeOpacity={0.75}
                    >
                      <Text style={styles.actionText}>
                        {member.role === "admin" ? "Demote" : "Make admin"}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={working}
                      onPress={() => confirmRemove(member)}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.removeText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))
          )}

          {community.is_admin ? (
            <>
              <Text style={[styles.sectionTitle, styles.detailsTitle]}>
                Community details
              </Text>

              <Text style={styles.label}>NAME</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                maxLength={120}
                editable={!working}
              />

              <Text style={styles.label}>DESCRIPTION</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                value={description}
                onChangeText={setDescription}
                maxLength={2000}
                multiline
                textAlignVertical="top"
                editable={!working}
              />

              <Text style={styles.label}>CITY</Text>
              <TextInput
                style={styles.input}
                value={city}
                onChangeText={setCity}
                maxLength={120}
                editable={!working}
              />

              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => void saveDetails()}
                disabled={working}
                activeOpacity={0.85}
              >
                <Text style={styles.buttonText}>Save details</Text>
              </TouchableOpacity>
            </>
          ) : null}

          {community.is_owner ? (
            <>
              <Text style={styles.dangerTitle}>Danger zone</Text>
              <TouchableOpacity
                style={styles.deleteButton}
                onPress={confirmDelete}
                disabled={working}
                activeOpacity={0.85}
              >
                <Text style={styles.buttonText}>Delete community</Text>
              </TouchableOpacity>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F5F3EF" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
  },
  headerTitle: { color: "#171717", fontSize: 17, fontWeight: "900" },
  doneText: { color: "#E85D68", fontSize: 14, fontWeight: "800" },
  content: { padding: 20, paddingBottom: 40 },
  sectionTitle: {
    color: "#171717",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 10,
  },
  detailsTitle: { marginTop: 28 },
  loading: { paddingVertical: 24, alignItems: "center" },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    padding: 12,
    marginBottom: 8,
  },
  memberInfo: { flex: 1 },
  memberName: { color: "#171717", fontSize: 14, fontWeight: "800" },
  memberRole: { color: "#89857F", fontSize: 11, fontWeight: "700", marginTop: 2 },
  memberActions: { flexDirection: "row", gap: 12 },
  actionText: { color: "#171717", fontSize: 12, fontWeight: "800" },
  removeText: { color: "#C94E5B", fontSize: 12, fontWeight: "800" },
  label: {
    color: "#8A867F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    borderRadius: 13,
    color: "#171717",
    fontSize: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  multiline: { minHeight: 90 },
  saveButton: {
    backgroundColor: "#171717",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  dangerTitle: {
    color: "#C94E5B",
    fontSize: 14,
    fontWeight: "900",
    marginTop: 32,
    marginBottom: 10,
  },
  deleteButton: {
    backgroundColor: "#C94E5B",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
});
