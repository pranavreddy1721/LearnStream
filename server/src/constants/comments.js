export const SUPPORTED_COMMENT_LANGUAGES = Object.freeze([
  { code: "en", label: "English" },
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "de", label: "German (Deutsch)" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "pt", label: "Portuguese (Português)" },
]);

export const COMMENT_LANGUAGE_CODES = Object.freeze(
  SUPPORTED_COMMENT_LANGUAGES.map((lang) => lang.code)
);

export const COMMENT_SORT_OPTIONS = Object.freeze(["newest", "oldest", "most_liked"]);

export const COMMENT_STATUS = Object.freeze({
  ACTIVE: "active",
  HIDDEN: "hidden",
  DELETED: "deleted",
});

export const REPORT_REASONS = Object.freeze([
  "spam",
  "harassment",
  "hate_speech",
  "inappropriate",
  "misinformation",
  "other",
]);

export const REPORT_STATUS = Object.freeze({
  PENDING: "pending",
  REVIEWED: "reviewed",
  DISMISSED: "dismissed",
});

export const MODERATION_ACTIONS = Object.freeze({
  HIDE: "hide",
  RESTORE: "restore",
  DELETE: "delete",
  DISMISS_REPORT: "dismiss_report",
});
