import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";

import {
  apiFetch,
  createCommunityPost,
  getToken,
  resolveMediaUrl,
} from "@/lib/api";
import DateTimeField from "@/components/date-time-field";
import { CommunityManager } from "@/components/community/community-manager";
import { useAuth } from "@/lib/auth-context";
import { parseServerDate } from "@/lib/date";
import type { Community, CommunityPost } from "@/lib/hangout-types";

const MAX_IMAGES = 6;

type PickedImage = {
  uri: string;
  name: string;
  type: string;
};

function formatWhen(dateString: string | null) {
  if (!dateString) {
    return "Time to be decided";
  }

  const date = parseServerDate(dateString);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function CommunityScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const params = useLocalSearchParams<{ id: string }>();
  const communityId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [community, setCommunity] = useState<Community | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [managing, setManaging] = useState(false);

  // Composer state
  const [composing, setComposing] = useState(false);
  const [kind, setKind] = useState<"update" | "event">("update");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [locationName, setLocationName] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [images, setImages] = useState<PickedImage[]>([]);
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    if (!communityId) {
      return;
    }

    setError("");

    try {
      const token = await getToken();
      const auth = token !== null;

      const [detail, feed] = await Promise.all([
        apiFetch<Community>(`/communities/${communityId}`, { auth, token }),
        apiFetch<CommunityPost[]>(`/communities/${communityId}/feed`, {
          auth,
          token,
        }),
      ]);

      setCommunity(detail);
      setPosts(feed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load the community."
      );
    }
  }, [communityId]);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      await load();

      if (active) {
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);

    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  async function toggleMembership() {
    if (!community || working) {
      return;
    }

    setWorking(true);

    try {
      if (community.is_member) {
        await apiFetch(`/communities/${community.id}/leave`, {
          method: "DELETE",
        });
      } else {
        await apiFetch(`/communities/${community.id}/join`, {
          method: "POST",
        });
      }

      await load();
    } catch (err) {
      Alert.alert(
        "Something went wrong",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setWorking(false);
    }
  }

  async function pickImages() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to add images.");
      return;
    }

    const remaining = MAX_IMAGES - images.length;

    if (remaining <= 0) {
      Alert.alert("Enough images", `You can add up to ${MAX_IMAGES} images.`);
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.8,
    });

    if (result.canceled) {
      return;
    }

    const additions: PickedImage[] = result.assets.map((asset, index) => ({
      uri: asset.uri,
      name: asset.fileName ?? `photo-${Date.now()}-${index}.jpg`,
      type: asset.mimeType ?? "image/jpeg",
    }));

    setImages((current) => [...current, ...additions].slice(0, MAX_IMAGES));
  }

  function resetComposer() {
    setKind("update");
    setTitle("");
    setBody("");
    setStartDate(null);
    setLocationName("");
    setExternalUrl("");
    setImages([]);
    setComposing(false);
  }

  async function publish() {
    if (!community || publishing) {
      return;
    }

    if (kind === "event" && !title.trim()) {
      Alert.alert("Missing title", "Events need a title.");
      return;
    }

    if (kind === "update" && !body.trim() && images.length === 0) {
      Alert.alert("Nothing to post", "Add a message or a photo.");
      return;
    }

    setPublishing(true);

    try {
      const token = await getToken();

      await createCommunityPost(
        community.id,
        {
          kind,
          title: title.trim() || undefined,
          body: body.trim() || undefined,
          startTime:
            kind === "event" && startDate
              ? startDate.toISOString()
              : undefined,
          locationName: locationName.trim() || undefined,
          externalUrl: externalUrl.trim() || undefined,
          images: images.map((image) => ({
            uri: image.uri,
            name: image.name,
            type: image.type,
          })),
        },
        token
      );

      resetComposer();
      await load();
    } catch (err) {
      Alert.alert(
        "Could not publish",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setPublishing(false);
    }
  }

  async function toggleRegistration(post: CommunityPost) {
    setWorking(true);

    try {
      const token = await getToken();
      const path = `/communities/${communityId}/posts/${post.id}/register`;

      await apiFetch(path, {
        method: post.is_registered ? "DELETE" : "POST",
        token,
      });

      await load();
    } catch (err) {
      Alert.alert(
        "Could not update RSVP",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setWorking(false);
    }
  }

  function confirmDelete(post: CommunityPost) {
    Alert.alert("Delete post", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await apiFetch(`/communities/${communityId}/posts/${post.id}`, {
              method: "DELETE",
            });
            await load();
          } catch (err) {
            Alert.alert(
              "Could not delete",
              err instanceof Error ? err.message : "Please try again."
            );
          }
        },
      },
    ]);
  }

  function openHangout(activityId: number) {
    router.push({
      pathname: "/activity/[id]",
      params: { id: String(activityId) },
    });
  }

  const canModerate = community?.is_admin === true;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor="#171717"
            />
          }
        >
          <TouchableOpacity
            style={styles.back}
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <Text style={styles.backText}>‹ Back</Text>
          </TouchableOpacity>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color="#171717" />
            </View>
          ) : error && !community ? (
            <View style={styles.centerBox}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity
                style={styles.retryButton}
                onPress={load}
                activeOpacity={0.85}
              >
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : community ? (
            <>
              {/* HEADER CARD */}
              <View style={styles.hero}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {community.name.charAt(0).toUpperCase()}
                  </Text>
                </View>

                <Text style={styles.name}>{community.name}</Text>

                <Text style={styles.heroMeta}>
                  {community.member_count}{" "}
                  {community.member_count === 1 ? "member" : "members"}
                  {community.city ? ` · ${community.city}` : ""}
                </Text>

                {community.description ? (
                  <Text style={styles.description}>
                    {community.description}
                  </Text>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.membershipButton,
                    community.is_member && styles.membershipButtonJoined,
                  ]}
                  onPress={toggleMembership}
                  activeOpacity={0.85}
                  disabled={working}
                >
                  <Text
                    style={[
                      styles.membershipText,
                      community.is_member && styles.membershipTextJoined,
                    ]}
                  >
                    {community.is_member
                      ? community.is_admin
                        ? "You're an admin · Leave"
                        : "Joined · Leave"
                      : "Join community"}
                  </Text>
                </TouchableOpacity>

                {community.is_admin ? (
                  <TouchableOpacity
                    style={styles.manageButton}
                    onPress={() => setManaging(true)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.manageText}>Manage community</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* ADMIN COMPOSER */}
              {canModerate ? (
                composing ? (
                  <View style={styles.composer}>
                    <View style={styles.kindRow}>
                      {(["update", "event"] as const).map((option) => (
                        <TouchableOpacity
                          key={option}
                          style={[
                            styles.kindChip,
                            kind === option && styles.kindChipActive,
                          ]}
                          onPress={() => setKind(option)}
                          activeOpacity={0.85}
                        >
                          <Text
                            style={[
                              styles.kindChipText,
                              kind === option && styles.kindChipTextActive,
                            ]}
                          >
                            {option === "update" ? "Update" : "Event"}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    {kind === "event" ? (
                      <TextInput
                        value={title}
                        onChangeText={setTitle}
                        placeholder="Event title"
                        placeholderTextColor="#9A968F"
                        style={styles.input}
                        maxLength={120}
                      />
                    ) : null}

                    <TextInput
                      value={body}
                      onChangeText={setBody}
                      placeholder={
                        kind === "event"
                          ? "What's the plan?"
                          : "Share an update with the group…"
                      }
                      placeholderTextColor="#9A968F"
                      style={[styles.input, styles.bodyInput]}
                      multiline
                      textAlignVertical="top"
                      maxLength={2000}
                    />

                    {kind === "event" ? (
                      <>
                        <Text style={styles.fieldLabel}>WHEN</Text>
                        <DateTimeField
                          value={startDate}
                          onChange={setStartDate}
                        />

                        <Text style={styles.fieldLabel}>WHERE</Text>
                        <TextInput
                          value={locationName}
                          onChangeText={setLocationName}
                          placeholder="e.g. Marina Beach"
                          placeholderTextColor="#9A968F"
                          style={styles.input}
                          maxLength={120}
                        />

                        <Text style={styles.fieldLabel}>
                          EXTERNAL RSVP LINK (OPTIONAL)
                        </Text>
                        <TextInput
                          value={externalUrl}
                          onChangeText={setExternalUrl}
                          placeholder="https://…"
                          placeholderTextColor="#9A968F"
                          style={styles.input}
                          autoCapitalize="none"
                          keyboardType="url"
                        />
                      </>
                    ) : null}

                    <View style={styles.imageRow}>
                      {images.map((image, index) => (
                        <View key={`${image.uri}-${index}`} style={styles.thumb}>
                          <Image
                            source={{ uri: image.uri }}
                            style={styles.thumbImage}
                          />
                          <TouchableOpacity
                            style={styles.thumbRemove}
                            onPress={() =>
                              setImages((current) =>
                                current.filter((_, i) => i !== index)
                              )
                            }
                            hitSlop={6}
                          >
                            <Text style={styles.thumbRemoveText}>✕</Text>
                          </TouchableOpacity>
                        </View>
                      ))}

                      {images.length < MAX_IMAGES ? (
                        <TouchableOpacity
                          style={styles.addImage}
                          onPress={pickImages}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.addImageText}>＋</Text>
                          <Text style={styles.addImageLabel}>Photo</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <View style={styles.composerActions}>
                      <TouchableOpacity
                        style={styles.cancelButton}
                        onPress={resetComposer}
                        activeOpacity={0.85}
                        disabled={publishing}
                      >
                        <Text style={styles.cancelText}>Cancel</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.publishButton,
                          publishing && styles.publishButtonBusy,
                        ]}
                        onPress={publish}
                        activeOpacity={0.85}
                        disabled={publishing}
                      >
                        {publishing ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={styles.publishText}>
                            {kind === "event" ? "Publish event" : "Post update"}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.composeTrigger}
                    onPress={() => setComposing(true)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.composeTriggerText}>
                      ＋ Post an update or event
                    </Text>
                  </TouchableOpacity>
                )
              ) : null}

              {/* FEED */}
              <Text style={styles.sectionTitle}>Feed</Text>

              {posts.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>Nothing posted yet</Text>
                  <Text style={styles.emptyText}>
                    {canModerate
                      ? "Post an update to get things going."
                      : "Check back soon for updates and events."}
                  </Text>
                </View>
              ) : (
                posts.map((post) => (
                  <View key={post.id} style={styles.postCard}>
                    <View style={styles.postHeader}>
                      <View style={styles.postAuthor}>
                        <Text style={styles.postAuthorName}>
                          {post.author_name}
                        </Text>
                        <Text style={styles.postTime}>
                          {formatWhen(post.created_at)}
                        </Text>
                      </View>

                      {post.kind === "event" ? (
                        <View style={styles.eventBadge}>
                          <Text style={styles.eventBadgeText}>EVENT</Text>
                        </View>
                      ) : null}
                    </View>

                    {post.title ? (
                      <Text style={styles.postTitle}>{post.title}</Text>
                    ) : null}

                    {post.body ? (
                      <Text style={styles.postBody}>{post.body}</Text>
                    ) : null}

                    {post.images.length > 0 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.postImages}
                      >
                        {post.images.map((url) => (
                          <Image
                            key={url}
                            source={{ uri: resolveMediaUrl(url) }}
                            style={styles.postImage}
                          />
                        ))}
                      </ScrollView>
                    ) : null}

                    {post.kind === "event" ? (
                      <View style={styles.eventInfo}>
                        <Text style={styles.eventInfoLine}>
                          🗓️ {formatWhen(post.start_time)}
                        </Text>

                        {post.location_name ? (
                          <Text style={styles.eventInfoLine}>
                            📍 {post.location_name}
                          </Text>
                        ) : null}

                        {post.external_url ? (
                          <TouchableOpacity
                            onPress={() => Linking.openURL(post.external_url!)}
                          >
                            <Text style={styles.externalLink}>
                              External RSVP →
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}

                    {post.kind === "event" ? (
                      <View style={styles.postActions}>
                        <TouchableOpacity
                          style={[
                            styles.rsvpButton,
                            post.is_registered && styles.rsvpButtonActive,
                          ]}
                          onPress={() => toggleRegistration(post)}
                          activeOpacity={0.85}
                          disabled={working || !community.is_member}
                        >
                          <Text
                            style={[
                              styles.rsvpText,
                              post.is_registered && styles.rsvpTextActive,
                            ]}
                          >
                            {post.is_registered
                              ? `Going · ${post.going_count}`
                              : `Register · ${post.going_count} going`}
                          </Text>
                        </TouchableOpacity>

                        {post.activity_id ? (
                          <TouchableOpacity
                            style={styles.hangoutButton}
                            onPress={() => openHangout(post.activity_id!)}
                            activeOpacity={0.85}
                          >
                            <Text style={styles.hangoutButtonText}>
                              Open hangout
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}

                    {community.is_admin || post.author_id === user?.id ? (
                      <TouchableOpacity
                        style={styles.deletePost}
                        onPress={() => confirmDelete(post)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.deletePostText}>Delete post</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))
              )}
            </>
          ) : null}
        </ScrollView>

        {community ? (
          <CommunityManager
            community={community}
            visible={managing}
            onClose={() => setManaging(false)}
            onChanged={load}
            onDeleted={() => router.replace("/communities")}
          />
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7F6F3" },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48 },
  back: { alignSelf: "flex-start", paddingVertical: 6, marginBottom: 6 },
  backText: { color: "#57534E", fontSize: 15, fontWeight: "700" },
  centerBox: { paddingVertical: 80, alignItems: "center" },
  errorText: { color: "#686560", fontSize: 13, textAlign: "center" },
  retryButton: {
    marginTop: 12,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: "#171717",
  },
  retryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  hero: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 18,
    alignItems: "center",
  },
  avatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#FFFFFF", fontSize: 26, fontWeight: "900" },
  name: {
    color: "#171717",
    fontSize: 22,
    fontWeight: "900",
    marginTop: 12,
    textAlign: "center",
    letterSpacing: -0.5,
  },
  heroMeta: {
    color: "#89857F",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 5,
  },
  description: {
    color: "#57534E",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 11,
  },
  membershipButton: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 15,
    backgroundColor: "#171717",
  },
  membershipButtonJoined: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D8D5CF",
  },
  membershipText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  membershipTextJoined: { color: "#57534E" },
  manageButton: { marginTop: 10, paddingVertical: 5, paddingHorizontal: 10 },
  manageText: {
    color: "#57534E",
    fontSize: 12,
    fontWeight: "800",
    textDecorationLine: "underline",
  },
  composeTrigger: {
    marginTop: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#C9C5BE",
    backgroundColor: "#FFFFFF",
    paddingVertical: 15,
    alignItems: "center",
  },
  composeTriggerText: { color: "#57534E", fontSize: 13, fontWeight: "800" },
  composer: {
    marginTop: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 15,
  },
  kindRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  kindChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCD8D2",
    backgroundColor: "#FFFFFF",
  },
  kindChipActive: { backgroundColor: "#171717", borderColor: "#171717" },
  kindChipText: { color: "#67635E", fontSize: 12, fontWeight: "800" },
  kindChipTextActive: { color: "#FFFFFF" },
  fieldLabel: {
    color: "#8A867F",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    minHeight: 50,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E2DFD9",
    backgroundColor: "#FFFFFF",
    color: "#171717",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 12,
  },
  bodyInput: { minHeight: 90 },
  imageRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  thumb: { width: 68, height: 68, borderRadius: 12, overflow: "hidden" },
  thumbImage: { width: "100%", height: "100%", backgroundColor: "#F0EFEC" },
  thumbRemove: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbRemoveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  addImage: {
    width: 68,
    height: 68,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#C9C5BE",
    alignItems: "center",
    justifyContent: "center",
  },
  addImageText: { color: "#57534E", fontSize: 20, fontWeight: "700" },
  addImageLabel: { color: "#89857F", fontSize: 9, fontWeight: "700" },
  composerActions: { flexDirection: "row", gap: 10, marginTop: 16 },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    paddingVertical: 13,
    alignItems: "center",
  },
  cancelText: { color: "#57534E", fontSize: 13, fontWeight: "800" },
  publishButton: {
    flex: 2,
    borderRadius: 14,
    backgroundColor: "#E85D68",
    paddingVertical: 13,
    alignItems: "center",
  },
  publishButtonBusy: { backgroundColor: "#E3B8BC" },
  publishText: { color: "#FFFFFF", fontSize: 13, fontWeight: "900" },
  sectionTitle: {
    color: "#171717",
    fontSize: 18,
    fontWeight: "800",
    marginTop: 24,
    marginBottom: 12,
  },
  empty: { paddingVertical: 40, alignItems: "center" },
  emptyTitle: { color: "#171717", fontSize: 16, fontWeight: "800" },
  emptyText: { color: "#77736D", fontSize: 12, marginTop: 6, textAlign: "center" },
  postCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E0DDD7",
    padding: 15,
    marginBottom: 14,
  },
  postHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  postAuthor: { flex: 1 },
  postAuthorName: { color: "#171717", fontSize: 14, fontWeight: "800" },
  postTime: { color: "#9A968F", fontSize: 10, marginTop: 2, fontWeight: "600" },
  eventBadge: {
    backgroundColor: "#FFF1F2",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  eventBadgeText: {
    color: "#B8434E",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  postTitle: {
    color: "#171717",
    fontSize: 17,
    fontWeight: "800",
    marginTop: 11,
  },
  postBody: {
    color: "#4A4844",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },
  postImages: { gap: 8, paddingTop: 12 },
  postImage: {
    width: 150,
    height: 150,
    borderRadius: 14,
    backgroundColor: "#F0EFEC",
  },
  eventInfo: { marginTop: 12, gap: 4 },
  eventInfoLine: { color: "#57534E", fontSize: 12, fontWeight: "600" },
  externalLink: {
    color: "#B34E5A",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 6,
  },
  postActions: { flexDirection: "row", gap: 10, marginTop: 14 },
  rsvpButton: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: "#171717",
    paddingVertical: 12,
    alignItems: "center",
  },
  rsvpButtonActive: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#171717",
  },
  rsvpText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  rsvpTextActive: { color: "#171717" },
  hangoutButton: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D8D5CF",
    paddingVertical: 12,
    alignItems: "center",
  },
  hangoutButtonText: { color: "#57534E", fontSize: 12, fontWeight: "800" },
  deletePost: { alignSelf: "flex-start", marginTop: 12 },
  deletePostText: { color: "#C94E5B", fontSize: 12, fontWeight: "700" },
});
