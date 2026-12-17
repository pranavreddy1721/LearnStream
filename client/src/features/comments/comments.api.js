import { apiClient } from "@/services/api";

export const DEFAULT_COMMENT_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "de", label: "German (Deutsch)" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "pt", label: "Portuguese (Português)" },
];

export const DEFAULT_REPORT_REASONS = [
  { value: "spam", label: "Spam or unwanted links" },
  { value: "harassment", label: "Harassment or abuse" },
  { value: "hate_speech", label: "Hate speech" },
  { value: "inappropriate", label: "Inappropriate language" },
  { value: "misinformation", label: "Misinformation" },
  { value: "other", label: "Other" },
];

export async function fetchCommentLanguages(signal) {
  const response = await apiClient.get("/comments/languages", { signal });
  return response.data;
}

export async function fetchComments(courseId, params = {}, signal) {
  const response = await apiClient.get(`/comments/courses/${courseId}`, { params, signal });
  return response.data;
}

export async function createComment(courseId, payload) {
  const response = await apiClient.post(`/comments/courses/${courseId}`, payload);
  return response.data;
}

export async function updateComment(commentId, content) {
  const response = await apiClient.patch(`/comments/${commentId}`, { content });
  return response.data;
}

export async function deleteComment(commentId) {
  const response = await apiClient.delete(`/comments/${commentId}`);
  return response.data;
}

export async function reactToComment(commentId, type) {
  const response = await apiClient.post(`/comments/${commentId}/reaction`, { type });
  return response.data;
}

export async function translateCommentRequest(commentId, targetLanguage) {
  const response = await apiClient.post(`/comments/${commentId}/translate`, { targetLanguage });
  return response.data;
}

export async function savePreferredLanguage(preferredLanguage) {
  const response = await apiClient.patch("/comments/preferences/language", { preferredLanguage });
  return response.data;
}

export async function reportCommentRequest(commentId, payload) {
  const response = await apiClient.post(`/comments/${commentId}/report`, payload);
  return response.data;
}

export async function searchMentionableUsers(q, signal) {
  const response = await apiClient.get("/comments/mentions/search", {
    params: { q },
    signal,
  });
  return response.data;
}

export async function fetchModerationQueue(params = {}, signal) {
  const response = await apiClient.get("/comments/admin/moderation", { params, signal });
  return response.data;
}

export async function applyModerationAction(commentId, payload) {
  const response = await apiClient.patch(`/comments/admin/moderation/${commentId}`, payload);
  return response.data;
}
