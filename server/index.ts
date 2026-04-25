import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "url";
import db from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || "damn-secret-key-change-in-production";

app.use(cors());
app.use(express.json());

// ─── Auth Middleware ────────────────────────────────────────────────────────────

function authMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: "Нет токена" });
  try {
    const token = header.split(" ")[1];
    const payload = jwt.verify(token, JWT_SECRET) as { id: string; username: string };
    (req as any).user = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Неверный токен" });
  }
}

// ─── Auth Routes ────────────────────────────────────────────────────────────────

app.post("/api/auth/register", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: "Заполните все поля" });
  if (!/^[a-zA-Z0-9]+$/.test(username)) return res.status(400).json({ error: "Только латинские буквы и цифры" });
  if (username.length < 2) return res.status(400).json({ error: "Ник минимум 2 символа" });
  if (password.length < 6) return res.status(400).json({ error: "Пароль минимум 6 символов" });

  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
  if (existing) return res.status(400).json({ error: "Такой ник уже занят" });

  const hash = bcrypt.hashSync(password, 10);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare("INSERT INTO users (id, username, password, createdAt) VALUES (?,?,?,?)").run(id, username, hash, now);

  const token = jwt.sign({ id, username }, JWT_SECRET);
  res.json({ token, user: { id, username, bio: "", avatar: "", createdAt: now } });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;
  if (!user) return res.status(400).json({ error: "Пользователь не найден" });
  if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: "Неверный пароль" });

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET);
  res.json({
    token,
    user: { id: user.id, username: user.username, bio: user.bio || "", avatar: user.avatar || "", createdAt: user.createdAt },
  });
});

app.post("/api/auth/guest", (_req, res) => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  const username = `guest_${suffix}`;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO users (id, username, password, createdAt) VALUES (?,?,?,?)").run(id, username, "", now);
  const token = jwt.sign({ id, username }, JWT_SECRET);
  res.json({ token, user: { id, username, bio: "", avatar: "", createdAt: now } });
});

// ─── User Routes ────────────────────────────────────────────────────────────────

app.get("/api/users/me", authMiddleware, (req, res) => {
  const { id } = (req as any).user;
  const user = db.prepare("SELECT id, username, bio, avatar, createdAt FROM users WHERE id = ?").get(id);
  res.json(user);
});

app.get("/api/users/:username", authMiddleware, (req, res) => {
  const user = db.prepare("SELECT id, username, bio, avatar, createdAt FROM users WHERE username = ?").get(req.params.username);
  if (!user) return res.status(404).json({ error: "Не найден" });
  res.json(user);
});

app.put("/api/users/bio", authMiddleware, (req, res) => {
  const { id } = (req as any).user;
  db.prepare("UPDATE users SET bio = ? WHERE id = ?").run((req.body.bio || "").slice(0, 150), id);
  res.json({ ok: true });
});

app.get("/api/users", authMiddleware, (_req, res) => {
  const users = db.prepare("SELECT id, username, bio, avatar, createdAt FROM users ORDER BY createdAt DESC").all();
  res.json(users);
});

// ─── Follows ────────────────────────────────────────────────────────────────────

app.get("/api/follows/:userId", authMiddleware, (req, res) => {
  const followers = db.prepare("SELECT followerId FROM follows WHERE followingId = ?").all(req.params.userId).map((r: any) => r.followerId);
  const following = db.prepare("SELECT followingId FROM follows WHERE followerId = ?").all(req.params.userId).map((r: any) => r.followingId);
  const isFollowing = db.prepare("SELECT 1 FROM follows WHERE followerId = ? AND followingId = ?").get((req as any).user.id, req.params.userId);
  res.json({ followers, following, isFollowing: !!isFollowing });
});

app.post("/api/follows/:userId", authMiddleware, (req, res) => {
  const followerId = (req as any).user.id;
  const followingId = req.params.userId;
  const existing = db.prepare("SELECT 1 FROM follows WHERE followerId = ? AND followingId = ?").get(followerId, followingId);
  if (existing) {
    db.prepare("DELETE FROM follows WHERE followerId = ? AND followingId = ?").run(followerId, followingId);
    res.json({ following: false });
  } else {
    db.prepare("INSERT INTO follows (followerId, followingId) VALUES (?,?)").run(followerId, followingId);
    // notify
    const me = db.prepare("SELECT username FROM users WHERE id = ?").get(followerId) as any;
    const id = crypto.randomUUID();
    db.prepare("INSERT INTO notifications (id, userId, type, fromUserId, fromUsername, targetId, targetType, createdAt, read) VALUES (?,?,?,?,?,?,?,?,0)").run(
      id, followingId, "follow", followerId, me.username, followerId, "post", new Date().toISOString()
    );
    res.json({ following: true });
  }
});

// ─── Posts ──────────────────────────────────────────────────────────────────────

app.get("/api/posts", authMiddleware, (req, res) => {
  const { following } = req.query;
  const userId = (req as any).user.id;
  let posts: any[];
  if (following === "true") {
    const followingIds = db.prepare("SELECT followingId FROM follows WHERE followerId = ?").all(userId).map((r: any) => r.followingId);
    followingIds.push(userId);
    const placeholders = followingIds.map(() => "?").join(",");
    posts = db.prepare(`SELECT * FROM posts WHERE userId IN (${placeholders}) ORDER BY createdAt DESC`).all(...followingIds);
  } else {
    posts = db.prepare("SELECT * FROM posts ORDER BY createdAt DESC").all();
  }
  posts = posts.map((p: any) => ({
    ...p,
    likes: JSON.parse(p.likes),
    reactions: JSON.parse(p.reactions),
    quotes: JSON.parse(p.quotes),
  }));
  res.json(posts);
});

app.post("/api/posts", authMiddleware, (req, res) => {
  const { id: userId, username } = (req as any).user;
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: "Пустой пост" });
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO posts (id, userId, username, content, createdAt, editedAt, likes, reactions, views, quotes) VALUES (?,?,?,?,?,NULL,'[]','{}',0,'[]')").run(
    id, userId, username, content.trim(), now
  );
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(id) as any;
  res.json({ ...post, likes: [], reactions: {}, quotes: [], views: 0 });
});

app.put("/api/posts/:id", authMiddleware, (req, res) => {
  const { id: userId } = (req as any).user;
  const post = db.prepare("SELECT * FROM posts WHERE id = ? AND userId = ?").get(req.params.id, userId) as any;
  if (!post) return res.status(403).json({ error: "Не ваш пост" });
  db.prepare("UPDATE posts SET content = ?, editedAt = ? WHERE id = ?").run(req.body.content.trim(), new Date().toISOString(), req.params.id);
  res.json({ ok: true });
});

app.delete("/api/posts/:id", authMiddleware, (req, res) => {
  const { id: userId } = (req as any).user;
  const post = db.prepare("SELECT id FROM posts WHERE id = ? AND userId = ?").get(req.params.id, userId);
  if (!post) return res.status(403).json({ error: "Не ваш пост" });
  db.prepare("DELETE FROM comments WHERE postId = ?").run(req.params.id);
  db.prepare("DELETE FROM bookmarks WHERE postId = ?").run(req.params.id);
  db.prepare("DELETE FROM posts WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

app.post("/api/posts/:id/like", authMiddleware, (req, res) => {
  const { id: userId } = (req as any).user;
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id) as any;
  if (!post) return res.status(404).json({ error: "Не найден" });
  const likes: string[] = JSON.parse(post.likes);
  const idx = likes.indexOf(userId);
  if (idx === -1) {
    likes.push(userId);
    if (post.userId !== userId) {
      const me = db.prepare("SELECT username FROM users WHERE id = ?").get(userId) as any;
      db.prepare("INSERT INTO notifications (id, userId, type, fromUserId, fromUsername, targetId, targetType, createdAt, read) VALUES (?,?,?,?,?,?,?,?,0)").run(
        crypto.randomUUID(), post.userId, "like", userId, me.username, req.params.id, "post", new Date().toISOString()
      );
    }
  } else {
    likes.splice(idx, 1);
  }
  db.prepare("UPDATE posts SET likes = ? WHERE id = ?").run(JSON.stringify(likes), req.params.id);
  res.json({ type: idx === -1 ? "added" : "removed", count: likes.length });
});

app.post("/api/posts/:id/reaction", authMiddleware, (req, res) => {
  const { id: userId } = (req as any).user;
  const { emoji } = req.body;
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id) as any;
  if (!post) return res.status(404).json({ error: "Не найден" });
  const reactions: Record<string, string[]> = JSON.parse(post.reactions);
  if (!reactions[emoji]) reactions[emoji] = [];
  const idx = reactions[emoji].indexOf(userId);
  if (idx === -1) {
    reactions[emoji].push(userId);
    const likes: string[] = JSON.parse(post.likes);
    const likeIdx = likes.indexOf(userId);
    if (likeIdx !== -1) { likes.splice(likeIdx, 1); db.prepare("UPDATE posts SET likes = ? WHERE id = ?").run(JSON.stringify(likes), req.params.id); }
  } else {
    reactions[emoji].splice(idx, 1);
  }
  if (reactions[emoji].length === 0) delete reactions[emoji];
  db.prepare("UPDATE posts SET reactions = ? WHERE id = ?").run(JSON.stringify(reactions), req.params.id);
  res.json({ ok: true });
});

app.post("/api/posts/:id/view", authMiddleware, (_req, res) => {
  db.prepare("UPDATE posts SET views = views + 1 WHERE id = ?").run(_req.params.id);
  res.json({ ok: true });
});

app.post("/api/posts/:id/quote", authMiddleware, (req, res) => {
  const { id: userId, username } = (req as any).user;
  const { content, quotedPostId } = req.body;
  const quoted = db.prepare("SELECT * FROM posts WHERE id = ?").get(quotedPostId) as any;
  if (!quoted) return res.status(404).json({ error: "Пост не найден" });
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const quotes = JSON.stringify([{ postId: quoted.id, userId: quoted.userId, username: quoted.username, content: quoted.content }]);
  db.prepare("INSERT INTO posts (id, userId, username, content, createdAt, editedAt, likes, reactions, views, quotes) VALUES (?,?,?,?,?,NULL,'[]','{}',0,?)").run(
    id, userId, username, content?.trim() || "", now, quotes
  );
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(id) as any;
  res.json({ ...post, likes: [], reactions: {}, quotes: JSON.parse(quotes), views: 0 });
});

// ─── Comments ───────────────────────────────────────────────────────────────────

app.get("/api/posts/:id/comments", authMiddleware, (_req, res) => {
  const comments = db.prepare("SELECT * FROM comments WHERE postId = ? ORDER BY createdAt ASC").all(_req.params.id);
  res.json(comments.map((c: any) => ({ ...c, likes: JSON.parse(c.likes) })));
});

app.post("/api/posts/:id/comments", authMiddleware, (req, res) => {
  const { id: userId, username } = (req as any).user;
  const { content, parentId } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: "Пустой комментарий" });
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO comments (id, postId, userId, username, content, createdAt, likes, parentId) VALUES (?,?,?,?,?,?,'[]',?)").run(
    id, req.params.id, userId, username, content.trim(), new Date().toISOString(), parentId || null
  );
  const post = db.prepare("SELECT userId FROM posts WHERE id = ?").get(req.params.id) as any;
  if (post && post.userId !== userId) {
    const me = db.prepare("SELECT username FROM users WHERE id = ?").get(userId) as any;
    db.prepare("INSERT INTO notifications (id, userId, type, fromUserId, fromUsername, targetId, targetType, createdAt, read) VALUES (?,?,?,?,?,?,?,?,0)").run(
      crypto.randomUUID(), post.userId, "comment", userId, me.username, req.params.id, "post", new Date().toISOString()
    );
  }
  const c = db.prepare("SELECT * FROM comments WHERE id = ?").get(id) as any;
  res.json({ ...c, likes: [] });
});

app.delete("/api/comments/:id", authMiddleware, (req, res) => {
  const { id: userId } = (req as any).user;
  const c = db.prepare("SELECT id FROM comments WHERE id = ? AND userId = ?").get(req.params.id, userId);
  if (!c) return res.status(403).json({ error: "Не ваш комментарий" });
  db.prepare("DELETE FROM comments WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

app.post("/api/comments/:id/like", authMiddleware, (req, res) => {
  const { id: userId } = (req as any).user;
  const c = db.prepare("SELECT * FROM comments WHERE id = ?").get(req.params.id) as any;
  if (!c) return res.status(404).json({ error: "Не найден" });
  const likes: string[] = JSON.parse(c.likes);
  const idx = likes.indexOf(userId);
  if (idx === -1) likes.push(userId); else likes.splice(idx, 1);
  db.prepare("UPDATE comments SET likes = ? WHERE id = ?").run(JSON.stringify(likes), req.params.id);
  res.json({ ok: true });
});

// ─── Bookmarks ──────────────────────────────────────────────────────────────────

app.get("/api/bookmarks", authMiddleware, (req, res) => {
  const userId = (req as any).user.id;
  const bm = db.prepare("SELECT postId FROM bookmarks WHERE userId = ?").all(userId) as any[];
  if (bm.length === 0) return res.json([]);
  const placeholders = bm.map(() => "?").join(",");
  const posts = db.prepare(`SELECT * FROM posts WHERE id IN (${placeholders}) ORDER BY createdAt DESC`).all(...bm.map((b: any) => b.postId));
  res.json(posts.map((p: any) => ({ ...p, likes: JSON.parse(p.likes), reactions: JSON.parse(p.reactions), quotes: JSON.parse(p.quotes) })));
});

app.post("/api/bookmarks/:postId", authMiddleware, (req, res) => {
  const userId = (req as any).user.id;
  const existing = db.prepare("SELECT 1 FROM bookmarks WHERE userId = ? AND postId = ?").get(userId, req.params.postId);
  if (existing) {
    db.prepare("DELETE FROM bookmarks WHERE userId = ? AND postId = ?").run(userId, req.params.postId);
    res.json({ bookmarked: false });
  } else {
    db.prepare("INSERT INTO bookmarks (userId, postId) VALUES (?,?)").run(userId, req.params.postId);
    res.json({ bookmarked: true });
  }
});

app.get("/api/bookmarks/:postId/status", authMiddleware, (req, res) => {
  const userId = (req as any).user.id;
  const existing = db.prepare("SELECT 1 FROM bookmarks WHERE userId = ? AND postId = ?").get(userId, req.params.postId);
  res.json({ bookmarked: !!existing });
});

// ─── Notifications ──────────────────────────────────────────────────────────────

app.get("/api/notifications", authMiddleware, (req, res) => {
  const userId = (req as any).user.id;
  const notifs = db.prepare("SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC").all(userId);
  res.json(notifs.map((n: any) => ({ ...n, read: !!n.read })));
});

app.get("/api/notifications/unread", authMiddleware, (req, res) => {
  const userId = (req as any).user.id;
  const count = db.prepare("SELECT COUNT(*) as c FROM notifications WHERE userId = ? AND read = 0").get(userId) as any;
  res.json({ count: count.c });
});

app.post("/api/notifications/read", authMiddleware, (req, res) => {
  const userId = (req as any).user.id;
  db.prepare("UPDATE notifications SET read = 1 WHERE userId = ?").run(userId);
  res.json({ ok: true });
});

// ─── Search ─────────────────────────────────────────────────────────────────────

app.get("/api/search/users", authMiddleware, (req, res) => {
  const q = (req.query.q as string || "").toLowerCase();
  if (!q) return res.json([]);
  const users = db.prepare("SELECT id, username, bio, avatar, createdAt FROM users WHERE LOWER(username) LIKE ?").all(`%${q}%`);
  res.json(users);
});

app.get("/api/search/posts", authMiddleware, (req, res) => {
  const q = (req.query.q as string || "").toLowerCase();
  const tag = req.query.tag as string;
  let posts: any[];
  if (tag) {
    posts = db.prepare("SELECT * FROM posts WHERE content LIKE ? ORDER BY createdAt DESC").all(`%#${tag}%`);
  } else if (q) {
    posts = db.prepare("SELECT * FROM posts WHERE LOWER(content) LIKE ? ORDER BY createdAt DESC").all(`%${q}%`);
  } else {
    return res.json([]);
  }
  res.json(posts.map((p: any) => ({ ...p, likes: JSON.parse(p.likes), reactions: JSON.parse(p.reactions), quotes: JSON.parse(p.quotes) })));
});

// ─── User posts ─────────────────────────────────────────────────────────────────

app.get("/api/users/:username/posts", authMiddleware, (req, res) => {
  const posts = db.prepare("SELECT * FROM posts WHERE username = ? ORDER BY createdAt DESC").all(req.params.username);
  res.json(posts.map((p: any) => ({ ...p, likes: JSON.parse(p.likes), reactions: JSON.parse(p.reactions), quotes: JSON.parse(p.quotes) })));
});

// ─── Serve Frontend (production) ────────────────────────────────────────────────

const distPath = path.join(__dirname, "..", "dist");
app.use(express.static(distPath));
app.get("*", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Damn server running on http://localhost:${PORT}`);
});
