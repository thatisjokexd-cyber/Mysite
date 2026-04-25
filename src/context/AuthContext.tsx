import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";
import type { Theme } from "../types";
import {
  apiLogin,
  apiRegister,
  apiGuestLogin,
  apiGetMe,
  clearToken,
} from "../utils/api";
import { getTheme, setTheme as saveTheme, applyTheme } from "../utils/storage";

type AuthUser = { id: string; username: string; bio: string; avatar: string; createdAt: string };

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  theme: Theme;
  setTheme: (t: Theme) => void;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (
    username: string,
    password: string,
    confirmPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  loginAsGuest: () => Promise<void>;
  logout: () => void;
  refreshUser: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyTheme(theme);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  // Restore session on mount
  useEffect(() => {
    const token = localStorage.getItem("damn-token");
    if (!token) { setLoading(false); return; }
    apiGetMe()
      .then((u) => setUser(u))
      .catch(() => { clearToken(); })
      .finally(() => setLoading(false));
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const u = await apiGetMe();
      setUser(u);
    } catch { /* ignore */ }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    try {
      const u = await apiLogin(username, password);
      setUser(u);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }, []);

  const register = useCallback(
    async (username: string, password: string, confirmPassword: string) => {
      if (!/^[a-zA-Z0-9]+$/.test(username))
        return { success: false, error: "Только латинские буквы и цифры" };
      if (username.length < 2)
        return { success: false, error: "Ник минимум 2 символа" };
      if (password.length < 6)
        return { success: false, error: "Пароль минимум 6 символов" };
      if (password !== confirmPassword)
        return { success: false, error: "Пароли не совпадают" };
      try {
        const u = await apiRegister(username, password);
        setUser(u);
        return { success: true };
      } catch (e: any) {
        return { success: false, error: e.message };
      }
    },
    []
  );

  const loginAsGuest = useCallback(async () => {
    sessionStorage.removeItem("damn-viewed");
    const u = await apiGuestLogin();
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem("damn-viewed");
    clearToken();
    setUser(null);
  }, []);

  const setTheme = useCallback(
    (t: Theme) => {
      setThemeState(t);
      saveTheme(t);
    },
    []
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-gray-600" />
      </div>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        theme,
        setTheme,
        login,
        register,
        loginAsGuest,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
