import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { apiGetAllUsers } from "../utils/api";

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiGetAllUsers().then((data) => { setUsers(data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const sorted = [...users].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-6 text-2xl font-bold text-gray-800 dark:text-gray-100">Пользователи</h1>
      {loading ? (
        <div className="flex justify-center py-12"><div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-gray-600" /></div>
      ) : sorted.length === 0 ? (
        <div className="py-12 text-center"><p className="font-medium text-gray-400">Нет пользователей</p></div>
      ) : (
        <div className="space-y-3">
          {sorted.map((u: any) => (
            <Link key={u.id} to={`/profile/${u.username}`} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-600 text-white text-sm font-bold dark:bg-gray-500">{u.username.charAt(0).toUpperCase()}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-gray-900 dark:text-gray-100">{u.username}</p>
                  {u.username.startsWith("guest_") && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">гость</span>}
                </div>
                {u.bio && <p className="mt-0.5 text-xs text-gray-400 line-clamp-1">{u.bio}</p>}
              </div>
              <svg className="h-5 w-5 text-gray-300" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
