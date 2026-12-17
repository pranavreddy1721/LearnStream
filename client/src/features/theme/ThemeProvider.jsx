import { useCallback, useEffect, useMemo, useState } from "react";
import { updateThemePreferenceRequest } from "@/features/auth/auth.api";
import { useAuth } from "@/features/auth/useAuth";
import {
  applyDocumentTheme,
  normalizeThemePreference,
  readStoredThemePreference,
  resolveEffectiveTheme,
  writeStoredThemePreference,
} from "@/utils/theme";
import { ThemeContext } from "./themeContext";

export function ThemeProvider({ children }) {
  const { user, isAuthenticated, setUser } = useAuth();
  const [guestPreference, setGuestPreference] = useState(() => readStoredThemePreference());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState("");

  const preference = isAuthenticated
    ? normalizeThemePreference(user?.themePreference)
    : guestPreference;

  useEffect(() => {
    if (isAuthenticated && user) {
      writeStoredThemePreference(normalizeThemePreference(user.themePreference));
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (preference !== "auto") {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30 * 1000);

    return () => window.clearInterval(timer);
  }, [preference]);

  const themeInfo = useMemo(
    () => resolveEffectiveTheme(preference, new Date(nowMs)),
    [preference, nowMs]
  );

  useEffect(() => {
    applyDocumentTheme(themeInfo.resolvedTheme);
  }, [themeInfo.resolvedTheme]);

  const setThemePreference = useCallback(
    async (nextValue) => {
      const normalized = normalizeThemePreference(nextValue);
      setThemeError("");

      if (!isAuthenticated) {
        setGuestPreference(normalized);
        writeStoredThemePreference(normalized);
        return { preference: normalized };
      }

      const previousPreference = normalizeThemePreference(user?.themePreference);
      if (normalized === previousPreference) {
        return { preference: normalized };
      }

      setSavingTheme(true);
      setUser((prev) => (prev ? { ...prev, themePreference: normalized } : prev));
      writeStoredThemePreference(normalized);

      try {
        const payload = await updateThemePreferenceRequest(normalized);
        const persistedUser = payload.data?.user;
        if (persistedUser) {
          setUser((prev) => (prev ? { ...prev, ...persistedUser } : persistedUser));
          writeStoredThemePreference(normalizeThemePreference(persistedUser.themePreference));
        }
        return payload.data;
      } catch (err) {
        setUser((prev) => (prev ? { ...prev, themePreference: previousPreference } : prev));
        writeStoredThemePreference(previousPreference);
        setThemeError(err.response?.data?.message || "Failed to save theme preference.");
        return null;
      } finally {
        setSavingTheme(false);
      }
    },
    [isAuthenticated, user?.themePreference, setUser]
  );

  const value = useMemo(
    () => ({
      ...themeInfo,
      savingTheme,
      themeError,
      setThemePreference,
      clearThemeError: () => setThemeError(""),
    }),
    [themeInfo, savingTheme, themeError, setThemePreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
