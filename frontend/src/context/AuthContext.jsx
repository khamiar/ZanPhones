import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import api, {
  AUTH_SESSION_EXPIRED_EVENT,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  refreshAccessToken,
  setAuthTokens,
} from "../services/api";

const AuthContext = createContext(null);
let sessionRestorePromise = null;

function restoreStoredSession() {
  if (!getRefreshToken()) return Promise.resolve(null);

  if (!sessionRestorePromise) {
    sessionRestorePromise = (async () => {
      try {
        await refreshAccessToken();
        const { data } = await api.get("auth/me/");
        return data;
      } catch {
        clearAuthTokens();
        return null;
      }
    })();
  }

  return sessionRestorePromise;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const handleSessionExpired = () => setUser(null);

    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
    restoreStoredSession().then((restoredUser) => {
      if (!isMounted) return;
      setUser(restoredUser);
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      window.removeEventListener(
        AUTH_SESSION_EXPIRED_EVENT,
        handleSessionExpired,
      );
    };
  }, []);

  const login = useCallback(async (username, password) => {
    try {
      const { data } = await api.post(
        "auth/login/",
        { username_or_email: username, password },
        { skipAuth: true, skipAuthRefresh: true },
      );
      setAuthTokens({ access: data.access, refresh: data.refresh });

      // Use the authenticated profile endpoint as the authoritative user
      // record rather than relying on the login response's copy.
      const profile = await api.get("auth/me/");
      setUser(profile.data);
      return profile.data;
    } catch {
      clearAuthTokens();
      setUser(null);
      throw new Error(
        "Unable to sign in with those credentials. Please try again.",
      );
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      if (!getAccessToken()) {
        if (!getRefreshToken()) {
          setUser(null);
          return null;
        }
        await refreshAccessToken();
      }

      const { data } = await api.get("auth/me/");
      setUser(data);
      return data;
    } catch {
      clearAuthTokens();
      setUser(null);
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    const refresh = getRefreshToken();

    try {
      if (refresh) {
        try {
          await api.post(
            "auth/logout/",
            { refresh },
            { skipAuthRefresh: true },
          );
        } catch (error) {
          // Logout requires a valid access token. If it expired, rotate the
          // refresh token and retry logout with the matching new pair.
          if (error.response?.status === 401 && getRefreshToken()) {
            await refreshAccessToken();
            const rotatedRefresh = getRefreshToken();
            if (rotatedRefresh) {
              await api.post(
                "auth/logout/",
                { refresh: rotatedRefresh },
                { skipAuthRefresh: true },
              );
            }
          }
        }
      }
    } catch {
      // Local logout must complete even if the API is unavailable.
    } finally {
      clearAuthTokens();
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      logout,
      refreshUser,
    }),
    [user, isLoading, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
