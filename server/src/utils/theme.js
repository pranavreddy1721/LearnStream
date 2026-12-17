import {
  IST_LIGHT_END_HOUR,
  IST_LIGHT_START_HOUR,
  IST_TIMEZONE,
  THEME_PREFERENCES,
} from "../constants/theme.js";

const istHourFormatter = new Intl.DateTimeFormat("en-US", {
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
  const parts = istHourFormatter.formatToParts(date);
  const rawHour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const rawMinute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);

  return {
    timeZone: IST_TIMEZONE,
    hour: rawHour % 24,
    minute: rawMinute,
  };
}

export function resolveAutomaticIstTheme(referenceDate = new Date()) {
  const { hour } = getIstClockInfo(referenceDate);
  // 5:00 AM to 11:59 AM IST -> light; 12:00 PM to 4:59 AM IST -> dark
  return hour >= IST_LIGHT_START_HOUR && hour < IST_LIGHT_END_HOUR ? "light" : "dark";
}

export function resolveUserTheme(themePreference, referenceDate = new Date()) {
  const preference = normalizeThemePreference(themePreference);
  const clock = getIstClockInfo(referenceDate);
  const scheduledTheme =
    clock.hour >= IST_LIGHT_START_HOUR && clock.hour < IST_LIGHT_END_HOUR ? "light" : "dark";

  if (preference === "light" || preference === "dark") {
    return {
      preference,
      resolvedTheme: preference,
      source: "manual",
      timeZone: clock.timeZone,
      istHour: clock.hour,
      scheduledTheme,
    };
  }

  return {
    preference: "auto",
    resolvedTheme: scheduledTheme,
    source: "ist_schedule",
    timeZone: clock.timeZone,
    istHour: clock.hour,
    scheduledTheme,
  };
}
