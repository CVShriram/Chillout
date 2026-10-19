import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { ChecklistItem } from "@/lib/hangout-types";

type ChecklistPanelProps = {
  activityId: number;
  isCreator: boolean;
};

export function ChecklistPanel({
  activityId,
  isCreator,
}: ChecklistPanelProps) {
  const { user } = useAuth();

  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setError("");

      const data = await apiFetch<ChecklistItem[]>(
        `/activities/${activityId}/checklist`
      );

      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load list.");
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    load();
  }, [load]);

  async function addItem() {
    const value = text.trim();

    if (!value || adding) {
      return;
    }

    setAdding(true);

    try {
      const created = await apiFetch<ChecklistItem>(
        `/activities/${activityId}/checklist`,
        { method: "POST", body: { text: value } }
      );

      setText("");
      setItems((current) => [...current, created]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add item.");
    } finally {
      setAdding(false);
    }
  }

  async function toggle(item: ChecklistItem) {
    if (busyId !== null) {
      return;
    }

    setBusyId(item.id);

    try {
      const updated = await apiFetch<ChecklistItem>(
        `/activities/${activityId}/checklist/${item.id}`,
        { method: "PATCH", body: { done: !item.done } }
      );

      setItems((current) =>
        current.map((row) =>
          row.id === item.id ? { ...row, ...updated } : row
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update item.");
    } finally {
      setBusyId(null);
    }
  }

  function confirmDelete(item: ChecklistItem) {
    Alert.alert("Remove item", `Delete "${item.text}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await apiFetch(`/activities/${activityId}/checklist/${item.id}`, {
              method: "DELETE",
            });

            setItems((current) => current.filter((row) => row.id !== item.id));
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete.");
          }
        },
      },
    ]);
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#E85D68" />
      </View>
    );
  }

  const doneCount = items.filter((item) => item.done).length;

  return (
    <View style={styles.container}>
      <View style={styles.addRow}>
        <TextInput
          style={styles.input}
          placeholder="Add an item, e.g. Theatre ticket ₹250"
          placeholderTextColor="#9A968F"
          value={text}
          onChangeText={setText}
          onSubmitEditing={addItem}
          returnKeyType="done"
        />

        <TouchableOpacity
          style={[styles.addButton, !text.trim() ? styles.addDisabled : null]}
          onPress={addItem}
          disabled={!text.trim() || adding}
        >
          {adding ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.addText}>Add</Text>
          )}
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {items.length > 0 ? (
        <Text style={styles.progress}>
          {doneCount} of {items.length} packed
        </Text>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyMark}>✅</Text>
            <Text style={styles.emptyTitle}>Nothing on the list</Text>
            <Text style={styles.emptyText}>
              Add what everyone needs to bring or remember.
            </Text>
          </View>
        ) : (
          items.map((item) => {
            const canDelete = isCreator || item.created_by === user?.id;

            return (
              <View key={item.id} style={styles.row}>
                <TouchableOpacity
                  style={styles.checkboxArea}
                  onPress={() => toggle(item)}
                  disabled={busyId === item.id}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.checkbox,
                      item.done ? styles.checkboxDone : null,
                    ]}
                  >
                    {item.done ? (
                      <Text style={styles.checkboxTick}>✓</Text>
                    ) : null}
                  </View>

                  <Text
                    style={[
                      styles.itemText,
                      item.done ? styles.itemTextDone : null,
                    ]}
                  >
                    {item.text}
                  </Text>
                </TouchableOpacity>

                {canDelete ? (
                  <TouchableOpacity
                    onPress={() => confirmDelete(item)}
                    hitSlop={8}
                  >
                    <Text style={styles.deleteText}>✕</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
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

  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },

  input: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#171717",
    fontSize: 14,
  },

  addButton: {
    backgroundColor: "#E85D68",
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    minWidth: 64,
    alignItems: "center",
  },

  addDisabled: {
    backgroundColor: "#E3B8BC",
  },

  addText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },

  error: {
    color: "#C94E5B",
    fontSize: 12,
    textAlign: "center",
    paddingHorizontal: 16,
    paddingBottom: 4,
  },

  progress: {
    color: "#9A968F",
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 8,
  },

  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 8,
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

  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },

  checkboxArea: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#D8D5CF",
    alignItems: "center",
    justifyContent: "center",
  },

  checkboxDone: {
    backgroundColor: "#E85D68",
    borderColor: "#E85D68",
  },

  checkboxTick: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
    marginTop: -1,
  },

  itemText: {
    flex: 1,
    color: "#171717",
    fontSize: 15,
  },

  itemTextDone: {
    color: "#9A968F",
    textDecorationLine: "line-through",
  },

  deleteText: {
    color: "#B4B0A8",
    fontSize: 17,
    fontWeight: "700",
    paddingHorizontal: 4,
  },
});
