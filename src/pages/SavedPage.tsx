import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiGetBookmarks } from "../utils/api";
import type { Post } from "../types";
import PostCard from "../components/PostCard";

export default function SavedPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);

  const loadBookmarks = async () => {
    if (!user) return;
    const data = await apiGetBookmarks();
    setPosts(data);
  };

  useEffect(() => { loadBookmarks(); }, [user]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-6 flex items-center gap-3">
        <Link to="/settings" className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-400 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700">
          <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
        </Link>
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100">Сохранённое</h1>
      </div>
      {posts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white py-16 text-center dark:border-gray-700 dark:bg-gray-800">
          <span className="text-5xl">📌</span>
          <p className="mt-4 font-medium text-gray-400">Нет сохранённых постов</p>
        </div>
      ) : (
        <div className="space-y-4">{posts.map((p) => <PostCard key={p.id} post={p} onUpdate={loadBookmarks} />)}</div>
      )}
    </div>
  );
}
