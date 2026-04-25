import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config";
import type { User, Post, Comment, Notification } from "../types";

// ─── Supabase client (если ключи не заданы — работает null client)
const hasKeys = SUPABASE_URL && SUPABASE_ANON_KEY;
const supabase: SupabaseClient | null = hasKeys
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    })
  : null;

// ─── Realtime callbacks
const realtimeChannels = new Map<string, RealtimeChannel>();
const postCallbacks = new Set<() => void>();
const commentCallbacks = new Map<string, Set<() => void>>();
const notifCallbacks = new Set<() => void>();

export function onPostsChange(cb: () => void) {
  postCallbacks.add(cb);
  return () => postCallbacks.delete(cb);
}

export function onCommentsChange(postId: string, cb: () => void) {
  if (!commentCallbacks.has(postId)) commentCallbacks.set(postId, new Set());
  commentCallbacks.get(postId)!.add(cb);
  return () => commentCallbacks.get(postId)?.delete(cb);
}

export function onNotificationsChange(cb: () => void) {
  notifCallbacks.add(cb);
  return () => notifCallbacks.delete(cb);
}

function notifyPosts() { postCallbacks.forEach((c) => c()); }
function notifyComments(postId: string) { commentCallbacks.get(postId)?.forEach((c) => c()); }
function notifyNotifs() { notifCallbacks.forEach((c) => c()); }

// ─── Setup realtime subscriptions
if (supabase) {
  const postsChan = supabase
    .channel("posts-changes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "posts" },
      () => notifyPosts()
    )
    .subscribe();
  realtimeChannels.set("posts", postsChan);

  const commentsChan = supabase
    .channel("comments-changes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "comments" },
      (payload) => {
        const postId = (payload as any).new?.post_id || (payload as any).old?.post_id;
        if (postId) notifyComments(postId);
      }
    )
    .subscribe();
  realtimeChannels.set("comments", commentsChan);

  const notifsChan = supabase
    .channel("notifications-changes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "notifications" },
      () => notifyNotifs()
    )
    .subscribe();
  realtimeChannels.set("notifications", notifsChan);
}

// ─── Helpers
function mapUser(row: any): Omit<User, "password"> {
  return { id: row.id, username: row.username, bio: row.bio || "", avatar: row.avatar || "", createdAt: row.created_at };
}

function mapPost(row: any): Post {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    content: row.content,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    likes: row.likes || [],
    reactions: row.reactions || {},
    views: row.views || 0,
    quotes: row.quotes || [],
  };
}

function mapComment(row: any): Comment {
  return {
    id: row.id,
    postId: row.post_id,
    userId: row.user_id,
    username: row.username,
    content: row.content,
    createdAt: row.created_at,
    likes: row.likes || [],
    parentId: row.parent_id,
  };
}

// ─── API: Auth ────────────────────────────────────────────────────────────────────

export async function apiLogin(username: string, password: string) {
  if (!supabase) throw new Error("Supabase не настроен");
  const { data: users } = await supabase.from("users").select("*").eq("username", username).single();
  if (!users) throw new Error("Пользователь не найден");
  // В простой версии пароль хранится как plaintext
  if (users.password_hash !== password) throw new Error("Неверный пароль");
  return mapUser(users);
}

export async function apiRegister(username: string, password: string) {
  if (!supabase) throw new Error("Supabase не настроен");
  const { data: existing } = await supabase.from("users").select("id").eq("username", username).single();
  if (existing) throw new Error("Такой ник уже занят");
  const { data, error } = await supabase
    .from("users")
    .insert({ username, password_hash: password })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return mapUser(data);
}

export async function apiGuestLogin() {
  if (!supabase) throw new Error("Supabase не настроен");
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  const username = `guest_${suffix}`;
  const { data, error } = await supabase.from("users").insert({ username, password_hash: "" }).select().single();
  if (error) throw new Error(error.message);
  return mapUser(data);
}

export async function apiGetMe(userId: string) {
  if (!supabase) return null;
  const { data } = await supabase.from("users").select("*").eq("id", userId).single();
  return data ? mapUser(data) : null;
}

export async function apiUpdateBio(userId: string, bio: string) {
  if (!supabase) return;
  await supabase.from("users").update({ bio: bio.slice(0, 150) }).eq("id", userId);
}

// ─── API: Users ───────────────────────────────────────────────────────────────────

export async function apiGetUser(username: string) {
  if (!supabase) return null;
  const { data } = await supabase.from("users").select("*").eq("username", username).single();
  return data ? mapUser(data) : null;
}

export async function apiGetAllUsers() {
  if (!supabase) return [];
  const { data } = await supabase.from("users").select("*").order("created_at", { ascending: false });
  return data ? data.map(mapUser) : [];
}

// ─── API: Follows ─────────────────────────────────────────────────────────────────

export async function apiGetFollows(userId: string) {
  if (!supabase) return { followers: [], following: [], isFollowing: false };
  const { data: fData } = await supabase.rpc("_get_follows", { p_user_id: userId });
  if (fData) return fData as any;
  const followersR = await supabase.from("follows").select("follower_id").eq("following_id", userId);
  const followingR = await supabase.from("follows").select("following_id").eq("follower_id", userId);
  return {
    followers: followersR.data?.map((r: any) => r.follower_id) || [],
    following: followingR.data?.map((r: any) => r.following_id) || [],
    isFollowing: false,
  };
}

export async function apiToggleFollow(followerId: string, followingId: string) {
  if (!supabase) return { following: false };
  const { data: existing } = await supabase.from("follows").select("*").eq("follower_id", followerId).eq("following_id", followingId).single();
  if (existing) {
    await supabase.from("follows").delete().eq("follower_id", followerId).eq("following_id", followingId);
    return { following: false };
  } else {
    await supabase.from("follows").insert({ follower_id: followerId, following_id: followingId });
    // notify
    const { data: me } = await supabase.from("users").select("username").eq("id", followerId).single();
    if (me) {
      await supabase.from("notifications").insert({
        user_id: followingId, type: "follow", from_user_id: followerId,
        from_username: me.username, target_id: followerId, target_type: "post",
      });
    }
    return { following: true };
  }
}

// ─── API: Posts ───────────────────────────────────────────────────────────────────

export async function apiGetPosts(userId: string, following = false) {
  if (!supabase) return [];
  let query = supabase.from("posts").select("*").order("created_at", { ascending: false });
  if (following) {
    const { data: follows } = await supabase.from("follows").select("following_id").eq("follower_id", userId);
    const ids = follows ? follows.map((f: any) => f.following_id) : [];
    ids.push(userId);
    query = query.in("user_id", ids);
  }
  const { data } = await query;
  return data ? data.map(mapPost) : [];
}

export async function apiCreatePost(userId: string, username: string, content: string) {
  if (!supabase) throw new Error("offline");
  const { data, error } = await supabase
    .from("posts")
    .insert({ user_id: userId, username, content })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return mapPost(data);
}

export async function apiUpdatePost(postId: string, userId: string, content: string) {
  if (!supabase) return;
  await supabase.from("posts").update({ content, edited_at: new Date().toISOString() }).eq("id", postId).eq("user_id", userId);
}

export async function apiDeletePost(postId: string, userId: string) {
  if (!supabase) return;
  await supabase.from("comments").delete().eq("post_id", postId);
  await supabase.from("bookmarks").delete().eq("post_id", postId);
  await supabase.from("posts").delete().eq("id", postId).eq("user_id", userId);
}

export async function apiToggleLike(postId: string, userId: string) {
  if (!supabase) return null;
  const { data } = await supabase.from("posts").select("likes").eq("id", postId).single();
  const likes: string[] = data?.likes || [];
  const idx = likes.indexOf(userId);
  if (idx === -1) likes.push(userId); else likes.splice(idx, 1);
  await supabase.from("posts").update({ likes }).eq("id", postId);
  return { type: idx === -1 ? "added" : "removed", count: likes.length };
}

export async function apiToggleReaction(postId: string, userId: string, emoji: string) {
  if (!supabase) return;
  const { data } = await supabase.from("posts").select("likes, reactions").eq("id", postId).single();
  const reactions: Record<string, string[]> = data?.reactions || {};
  if (!reactions[emoji]) reactions[emoji] = [];
  const idx = reactions[emoji].indexOf(userId);
  if (idx === -1) {
    reactions[emoji].push(userId);
    const likes: string[] = data?.likes || [];
    const li = likes.indexOf(userId);
    if (li !== -1) { likes.splice(li, 1); await supabase.from("posts").update({ likes }).eq("id", postId); }
  } else { reactions[emoji].splice(idx, 1); }
  if (reactions[emoji].length === 0) delete reactions[emoji];
  await supabase.from("posts").update({ reactions }).eq("id", postId);
}

export async function apiIncrementViews(postId: string) {
  if (!supabase) return;
  await supabase.rpc("_increment_views", { p_post_id: postId });
}

export async function apiCreateQuotePost(userId: string, username: string, content: string, quotedPost: any) {
  if (!supabase) throw new Error("offline");
  const quotes = [{ postId: quotedPost.id, userId: quotedPost.user_id, username: quotedPost.username, content: quotedPost.content }];
  const { data, error } = await supabase
    .from("posts")
    .insert({ user_id: userId, username, content, quotes })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return mapPost(data);
}

export async function apiGetUserPosts(username: string) {
  if (!supabase) return [];
  const { data } = await supabase.from("posts").select("*").eq("username", username).order("created_at", { ascending: false });
  return data ? data.map(mapPost) : [];
}

// ─── API: Comments ────────────────────────────────────────────────────────────────

export async function apiGetComments(postId: string) {
  if (!supabase) return [];
  const { data } = await supabase.from("comments").select("*").eq("post_id", postId).order("created_at", { ascending: true });
  return data ? data.map(mapComment) : [];
}

export async function apiCreateComment(postId: string, userId: string, username: string, content: string, parentId: string | null) {
  if (!supabase) throw new Error("offline");
  const { data, error } = await supabase
    .from("comments")
    .insert({ post_id: postId, user_id: userId, username, content, parent_id: parentId })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return mapComment(data);
}

export async function apiDeleteComment(commentId: string, userId: string) {
  if (!supabase) return;
  await supabase.from("comments").delete().eq("id", commentId).eq("user_id", userId);
}

export async function apiToggleCommentLike(commentId: string, userId: string) {
  if (!supabase) return;
  const { data } = await supabase.from("comments").select("likes").eq("id", commentId).single();
  const likes: string[] = data?.likes || [];
  const idx = likes.indexOf(userId);
  if (idx === -1) likes.push(userId); else likes.splice(idx, 1);
  await supabase.from("comments").update({ likes }).eq("id", commentId);
}

// ─── API: Bookmarks ───────────────────────────────────────────────────────────────

export async function apiGetBookmarks(userId: string) {
  if (!supabase) return [];
  const { data: bm } = await supabase.from("bookmarks").select("post_id").eq("user_id", userId);
  if (!bm || bm.length === 0) return [];
  const ids = bm.map((b: any) => b.post_id);
  const { data } = await supabase.from("posts").select("*").in("id", ids).order("created_at", { ascending: false });
  return data ? data.map(mapPost) : [];
}

export async function apiToggleBookmark(userId: string, postId: string) {
  if (!supabase) return { bookmarked: false };
  const { data } = await supabase.from("bookmarks").select("*").eq("user_id", userId).eq("post_id", postId).single();
  if (data) {
    await supabase.from("bookmarks").delete().eq("user_id", userId).eq("post_id", postId);
    return { bookmarked: false };
  } else {
    await supabase.from("bookmarks").insert({ user_id: userId, post_id: postId });
    return { bookmarked: true };
  }
}

export async function apiGetBookmarkStatus(userId: string, postId: string) {
  if (!supabase) return { bookmarked: false };
  const { data } = await supabase.from("bookmarks").select("*").eq("user_id", userId).eq("post_id", postId).single();
  return { bookmarked: !!data };
}

// ─── API: Notifications ───────────────────────────────────────────────────────────

export async function apiGetNotifications(userId: string) {
  if (!supabase) return [];
  const { data } = await supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false });
  return data || [];
}

export async function apiGetUnreadCount(userId: string) {
  if (!supabase) return { count: 0 };
  const { count } = await supabase.from("notifications").select("*", { count: "exact", head: true }).eq("user_id", userId).eq("read", false);
  return { count: count || 0 };
}

export async function apiMarkNotificationsRead(userId: string) {
  if (!supabase) return;
  await supabase.from("notifications").update({ read: true }).eq("user_id", userId);
}

export async function apiAddNotification(notif: {
  userId: string; type: string; fromUserId: string; fromUsername: string;
  targetId: string; targetType: string;
}) {
  if (!supabase) return;
  await supabase.from("notifications").insert({
    user_id: notif.userId, type: notif.type, from_user_id: notif.fromUserId,
    from_username: notif.fromUsername, target_id: notif.targetId, target_type: notif.targetType,
  });
}

// ─── API: Search ──────────────────────────────────────────────────────────────────

export async function apiSearchUsers(q: string) {
  if (!supabase) return [];
  const { data } = await supabase.from("users").select("*").ilike("username", `%${q}%`);
  return data ? data.map(mapUser) : [];
}

export async function apiSearchPosts(q: string) {
  if (!supabase) return [];
  const { data } = await supabase.from("posts").select("*").ilike("content", `%${q}%`).order("created_at", { ascending: false });
  return data ? data.map(mapPost) : [];
}

export async function apiSearchByTag(tag: string) {
  if (!supabase) return [];
  const { data } = await supabase.from("posts").select("*").ilike("content", `%#${tag}%`).order("created_at", { ascending: false });
  return data ? data.map(mapPost) : [];
}
