export const THEME_PREFERENCES = Object.freeze(["auto", "light", "dark"]);

export const IST_TIMEZONE = "Asia/Kolkata";
export const IST_LIGHT_START_HOUR = 5;
export const IST_LIGHT_END_HOUR = 12;
export const THEME_STORAGE_KEY = "learnstream_theme_preference";

const istFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  hour: "numeric",
  minute: "numeric",
  hour12: false,
});

export function normalizeThemePreference(value) {
  if (typeof value === "string" && THEME_PREFERENCES.includes(value)) {
    return value;
  }
  return "auto";
}

export function getIstClockInfo(referenceDate = new Date()) {
  const date = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const parts = istFormatter.formatToParts(date);
  const rawHour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const rawMinute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);

  return {
    timeZone: IST_TIMEZONE,
    hour: rawHour % 24,
    minute: rawMinute,
  };
}

export function resolveIstScheduledTheme(referenceDate = new Date()) {
  const { hour } = getIstClockInfo(referenceDate);
  // 5:00 AM to 11:59 AM IST -> light; 12:00 PM to 4:59 AM IST -> dark
  return hour >= IST_LIGHT_START_HOUR && hour < IST_LIGHT_END_HOUR ? "light" : "dark";
}

export function resolveEffectiveTheme(themePreference, referenceDate = new Date()) {
  const preference = normalizeThemePreference(themePreference);
  const clock = getIstClockInfo(referenceDate);
  const scheduledTheme =
    clock.hour >= IST_LIGHT_START_HOUR && clock.hour < IST_LIGHT_END_HOUR ? "light" : "dark";

  if (preference === "light" || preference === "dark") {
    return {
      preference,
      resolvedTheme: preference,
      source: "manual",
      scheduledTheme,
      timeZone: clock.timeZone,
      istHour: clock.hour,
    };
  }

  return {
    preference: "auto",
    resolvedTheme: scheduledTheme,
    source: "ist_schedule",
    scheduledTheme,
    timeZone: clock.timeZone,
    istHour: clock.hour,
  };
}

export function readStoredThemePreference() {
  if (typeof window === "undefined") {
    return "auto";
  }
  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "auto";
  }
}

export function writeStoredThemePreference(value) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, normalizeThemePreference(value));
  } catch {
    // Ignore storage quota or private-mode errors cleanly
  }
}

export function applyDocumentTheme(resolvedTheme) {
  if (typeof document === "undefined") {
    return;
  }
  const active = resolvedTheme === "light" ? "light" : "dark";
  const root = document.documentElement;
  const previous = root.dataset.theme;
  const shouldSuppressTransitions = Boolean(previous && previous !== active);

  if (shouldSuppressTransitions) {
    root.classList.add("theme-switching");
  }

  root.dataset.theme = active;
  root.classList.toggle("dark", active === "dark");
  root.style.colorScheme = active;

  if (shouldSuppressTransitions) {
    // Force layout flush so light/dark surfaces paint atomically in a single frame
    void window.getComputedStyle(root).colorScheme;
    window.requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
  }
}
