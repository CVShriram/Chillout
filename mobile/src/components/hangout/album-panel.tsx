import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";

import { apiFetch, resolveMediaUrl, uploadActivityMedia } from "@/lib/api";
import type { AlbumItem } from "@/lib/hangout-types";

const { width } = Dimensions.get("window");
const GAP = 12;
const H_PADDING = 16;
const TILE = Math.floor((width - H_PADDING * 2 - GAP) / 2);

type AlbumPanelProps = {
  activityId: number;
};

/** In-app player for a video stored in the hangout album. */
function AlbumVideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });

  return (
    <View style={styles.videoTile}>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="cover"
        nativeControls
        fullscreenOptions={{ enable: true }}
      />
      <Text style={styles.videoLabel}>Video · tap to play</Text>
    </View>
  );
}

function fallbackName(asset: ImagePicker.ImagePickerAsset, index: number) {
  if (asset.fileName) {
    return asset.fileName;
  }

  const type = asset.type === "video" ? "video" : "photo";
  const ext = type === "video" ? "mp4" : "jpg";

  return `${type}-${Date.now()}-${index}.${ext}`;
}

export function AlbumPanel({ activityId }: AlbumPanelProps) {
  const [items, setItems] = useState<AlbumItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");

      const data = await apiFetch<AlbumItem[]>(
        `/activities/${activityId}/media`
      );

      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load album.");
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    load();
  }, [load]);

  async function pickAndUpload() {
    if (uploading) {
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        "Permission needed",
        "Allow photo access to add pictures to the album."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      quality: 0.8,
      selectionLimit: 10,
    });

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    setUploading(true);
    setError("");

    try {
      for (let index = 0; index < result.assets.length; index += 1) {
        const asset = result.assets[index];
        const isVideo = asset.type === "video";

        await uploadActivityMedia(
          activityId,
          {
            uri: asset.uri,
            name: fallbackName(asset, index),
            type: asset.mimeType ?? (isVideo ? "video/mp4" : "image/jpeg"),
          },
          isVideo ? "video" : "photo"
        );
      }

      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  function confirmDelete(item: AlbumItem) {
    Alert.alert("Remove from album", "Delete this item for everyone?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await apiFetch(`/activities/${activityId}/media/${item.id}`, {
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

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>
          {items.length} {items.length === 1 ? "item" : "items"}
        </Text>

        <TouchableOpacity
          style={[styles.addButton, uploading ? styles.addButtonBusy : null]}
          onPress={pickAndUpload}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.addButtonText}>+ Add photos</Text>
          )}
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ScrollView
        contentContainerStyle={styles.grid}
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyMark}>📷</Text>
            <Text style={styles.emptyTitle}>The album is empty</Text>
            <Text style={styles.emptyText}>
              Add photos and videos to remember the hangout.
            </Text>
          </View>
        ) : (
          items.map((item) => (
            <View key={item.id} style={styles.tile}>
              {item.media_type === "video" ? (
                <AlbumVideoPlayer uri={resolveMediaUrl(item.url)} />
              ) : (
                <Image
                  source={{ uri: resolveMediaUrl(item.url) }}
                  style={styles.photo}
                />
              )}

              <View style={styles.tileFooter}>
                <Text style={styles.tileAuthor} numberOfLines={1}>
                  {item.user_name}
                </Text>

                {item.is_mine ? (
                  <TouchableOpacity
                    onPress={() => confirmDelete(item)}
                    hitSlop={8}
                  >
                    <Text style={styles.deleteText}>Delete</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ))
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

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: H_PADDING,
    paddingTop: 14,
    paddingBottom: 8,
  },

  headerTitle: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "800",
  },

  addButton: {
    backgroundColor: "#E85D68",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minWidth: 110,
    alignItems: "center",
  },

  addButtonBusy: {
    backgroundColor: "#E3B8BC",
  },

  addButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },

  error: {
    color: "#C94E5B",
    fontSize: 12,
    textAlign: "center",
    paddingHorizontal: H_PADDING,
    paddingBottom: 6,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
    paddingHorizontal: H_PADDING,
    paddingTop: 6,
    paddingBottom: 24,
  },

  empty: {
    width: "100%",
    alignItems: "center",
    paddingTop: 60,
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
    paddingHorizontal: 30,
  },

  tile: {
    width: TILE,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2DFD9",
  },

  photo: {
    width: "100%",
    height: TILE,
    backgroundColor: "#F0EFEC",
  },

  videoTile: {
    width: "100%",
    backgroundColor: "#171717",
    overflow: "hidden",
  },

  video: {
    width: "100%",
    height: TILE - 22,
    backgroundColor: "#000000",
  },

  videoLabel: {
    color: "#D8D5CF",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
    paddingVertical: 5,
  },

  tileFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },

  tileAuthor: {
    flex: 1,
    color: "#686560",
    fontSize: 12,
    fontWeight: "600",
  },

  deleteText: {
    color: "#C94E5B",
    fontSize: 12,
    fontWeight: "700",
  },
});
