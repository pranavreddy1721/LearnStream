import axios from "axios";
import { useCallback, useEffect, useMemo, useState } from "react";
import { setAccessToken, setUnauthorizedHandler } from "@/services/api";
import { writeStoredThemePreference } from "@/utils/theme";
import { fetchCurrentUser, logoutAccount } from "./auth.api";
import { AuthContext } from "./authContext";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    const controller = new AbortController();

    fetchCurrentUser(controller.signal)
      .then((payload) => {
        setUser(payload.data?.user || null);
      })
      .catch((error) => {
        if (axios.isCancel(error)) {
          return;
        }
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInitializing(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const establishSession = useCallback((nextUser, accessToken) => {
    if (accessToken) {
      setAccessToken(accessToken);
    }
    setUser(nextUser || null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } finally {
      writeStoredThemePreference("auto");
      clearSession();
    }
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      initializing,
      isAuthenticated: Boolean(user),
      establishSession,
      setUser,
      logout,
    }),
    [user, initializing, establishSession, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
