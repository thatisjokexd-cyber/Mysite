// ─── API Client ──────────────────────────────────────────────────────────────────

const BASE = "/api";

function getToken(): string | null {
  return localStorage.getItem("damn-token");
}

export function setToken(t: string) {
  localStorage.setItem("damn-token", t);
}

export function clearToken() {
  localStorage.removeItem("damn-token");
}

async function req<T = any>(
  method: string,
  url: string,
  body?: any
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";

  const res = await fetch(BASE + url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401) {
    clearToken();
    localStorage.removeItem("damn-current-user");
    if (window.location.pathname !== "/login" && window.location.pathname !== "/register") {
      window.location.href = "/login";
    }
    throw new Error("Unauthorized");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Network error" }));
    throw new Error(err.error || "Server error");
  }

  return res.json();
}

// ─── Auth ────────────────────────────────────────────────────────────────────────

export async function apiLogin(username: string, password: string) {
  const data = await req<any>("POST", "/auth/login", { username, password });
  setToken(data.token);
  return data.user;
}

export async function apiRegister(username: string, password: string) {
  const data = await req<any>("POST", "/auth/register", { username, password });
  setToken(data.token);
  return data.user;
}

export async function apiGuestLogin() {
  const data = await req<any>("POST", "/auth/guest");
  setToken(data.token);
  return data.user;
}

export async function apiGetMe() {
  return req<any>("GET", "/users/me");
}

// ─── Users ───────────────────────────────────────────────────────────────────────

export async function apiGetUser(username: string) {
  return req<any>("GET", `/users/${username}`);
}

export async function apiGetAllUsers() {
  return req<any[]>("GET", "/users");
}

export async function apiUpdateBio(bio: string) {
  return req("PUT", "/users/bio", { bio });
}

// ─── Follows ─────────────────────────────────────────────────────────────────────

export async function apiGetFollows(userId: string) {
  return req<{ followers: string[]; following: string[]; isFollowing: boolean }>(
    "GET",
    `/follows/${userId}`
  );
}

export async function apiToggleFollow(userId: string) {
  return req<{ following: boolean }>("POST", `/follows/${userId}`);
}

// ─── Posts ───────────────────────────────────────────────────────────────────────

export async function apiGetPosts(following = false) {
  return req<any[]>("GET", `/posts?following=${following}`);
}

export async function apiCreatePost(content: string) {
  return req<any>("POST", "/posts", { content });
}

export async function apiUpdatePost(postId: string, content: string) {
  return req("PUT", `/posts/${postId}`, { content });
}

export async function apiDeletePost(postId: string) {
  return req("DELETE", `/posts/${postId}`);
}

export async function apiToggleLike(postId: string) {
  return req<{ type: string; count: number }>("POST", `/posts/${postId}/like`);
}

export async function apiToggleReaction(postId: string, emoji: string) {
  return req("POST", `/posts/${postId}/reaction`, { emoji });
}

export async function apiIncrementViews(postId: string) {
  return req("POST", `/posts/${postId}/view`);
}

export async function apiCreateQuotePost(content: string, quotedPostId: string) {
  return req<any>("POST", `/posts/${quotedPostId}/quote`, { content, quotedPostId });
}

export async function apiGetUserPosts(username: string) {
  return req<any[]>("GET", `/users/${username}/posts`);
}

// ─── Comments ────────────────────────────────────────────────────────────────────

export async function apiGetComments(postId: string) {
  return req<any[]>("GET", `/posts/${postId}/comments`);
}

export async function apiCreateComment(
  postId: string,
  content: string,
  parentId: string | null
) {
  return req<any>("POST", `/posts/${postId}/comments`, { content, parentId });
}

export async function apiDeleteComment(commentId: string) {
  return req("DELETE", `/comments/${commentId}`);
}

export async function apiToggleCommentLike(commentId: string) {
  return req("POST", `/comments/${commentId}/like`);
}

// ─── Bookmarks ───────────────────────────────────────────────────────────────────

export async function apiGetBookmarks() {
  return req<any[]>("GET", "/bookmarks");
}

export async function apiToggleBookmark(postId: string) {
  return req<{ bookmarked: boolean }>("POST", `/bookmarks/${postId}`);
}

export async function apiGetBookmarkStatus(postId: string) {
  return req<{ bookmarked: boolean }>("GET", `/bookmarks/${postId}/status`);
}

// ─── Notifications ───────────────────────────────────────────────────────────────

export async function apiGetNotifications() {
  return req<any[]>("GET", "/notifications");
}

export async function apiGetUnreadCount() {
  return req<{ count: number }>("GET", "/notifications/unread");
}

export async function apiMarkNotificationsRead() {
  return req("POST", "/notifications/read");
}

// ─── Search ──────────────────────────────────────────────────────────────────────

export async function apiSearchUsers(q: string) {
  return req<any[]>("GET", `/search/users?q=${encodeURIComponent(q)}`);
}

export async function apiSearchPosts(q: string) {
  return req<any[]>("GET", `/search/posts?q=${encodeURIComponent(q)}`);
}

export async function apiSearchByTag(tag: string) {
  return req<any[]>("GET", `/search/posts?tag=${encodeURIComponent(tag)}`);
}
