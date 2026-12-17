import { apiClient } from "@/services/api";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1";

export async function fetchCourses(params = {}, signal) {
  const response = await apiClient.get("/courses", { params, signal });
  return response.data;
}

export async function fetchCourseDetails(slugOrId, signal) {
  const response = await apiClient.get(`/courses/${slugOrId}`, { signal });
  return response.data;
}

export async function saveLessonProgress(courseId, lessonId, payload) {
  const response = await apiClient.put(`/courses/${courseId}/lessons/${lessonId}/progress`, payload);
  return response.data;
}

export async function updateLessonCompletion(courseId, lessonId, completed) {
  const response = await apiClient.patch(
    `/courses/${courseId}/lessons/${lessonId}/completion`,
    { completed }
  );
  return response.data;
}

export function getLessonStreamUrl(lessonId, quality = null) {
  const base = `${apiBaseUrl}/stream/lessons/${lessonId}`;
  return quality ? `${base}?quality=${encodeURIComponent(quality)}` : base;
}

export function getLessonSubtitleUrl(lessonId, lang) {
  return `${apiBaseUrl}/stream/lessons/${lessonId}/subtitles/${lang}`;
}
