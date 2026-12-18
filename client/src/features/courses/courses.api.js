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

export async function issueLessonStreamToken(lessonId, options = null, signalArg = undefined) {
  const quality = typeof options === "string" ? options : options?.quality || null;
  const renew = typeof options === "object" && options ? Boolean(options.renew) : false;
  const signal =
    signalArg !== undefined
      ? signalArg
      : typeof options === "object" && options
        ? options.signal
        : undefined;

  const body = {};
  if (quality) {
    body.quality = quality;
  }
  if (renew) {
    body.renew = true;
  }

  const response = await apiClient.post(`/stream/lessons/${lessonId}/token`, body, { signal });
  return response.data;
}

export function getLessonStreamUrl(lessonId, options = null) {
  const quality = typeof options === "string" ? options : options?.quality || null;
  const streamToken = typeof options === "object" && options ? options.streamToken : null;

  const base = `${apiBaseUrl}/stream/lessons/${lessonId}`;
  const params = new URLSearchParams();
  if (quality) {
    params.set("quality", quality);
  }
  if (streamToken) {
    params.set("token", streamToken);
  }
  const queryString = params.toString();
  return queryString ? `${base}?${queryString}` : base;
}

export function getLessonSubtitleUrl(lessonId, lang, streamToken = null) {
  const base = `${apiBaseUrl}/stream/lessons/${lessonId}/subtitles/${lang}`;
  if (!streamToken) {
    return base;
  }
  return `${base}?token=${encodeURIComponent(streamToken)}`;
}
