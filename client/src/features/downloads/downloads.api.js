import { apiClient } from "@/services/api";

export async function fetchDownloadQuota(signal) {
  const response = await apiClient.get("/downloads/quota", { signal });
  return response.data;
}

export async function fetchDownloadHistory(limit = 25, signal) {
  const response = await apiClient.get("/downloads/history", {
    params: { limit },
    signal,
  });
  return response.data;
}

export async function requestLessonDownload(lessonId) {
  const response = await apiClient.post(`/downloads/lessons/${lessonId}/request`);
  return response.data;
}

export async function cancelLessonDownload(downloadId, reason = "Cancelled by user") {
  const response = await apiClient.post(`/downloads/${downloadId}/cancel`, { reason });
  return response.data;
}

export function triggerBrowserFileSave(blob, fileName) {
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
}

export async function performLessonDownload(lessonId, { signal, onProgress } = {}) {
  const requestPayload = await requestLessonDownload(lessonId);
  const { downloadId, streamUrl, fileName, quota } = requestPayload.data;

  try {
    const fileResponse = await apiClient.get(streamUrl, {
      responseType: "blob",
      signal,
      onDownloadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          onProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
        }
      },
    });

    triggerBrowserFileSave(fileResponse.data, fileName);
    return { downloadId, fileName, quota };
  } catch (error) {
    if (error.name === "CanceledError" || error.code === "ERR_CANCELED") {
      await cancelLessonDownload(downloadId, "Cancelled by user").catch(() => {});
    }
    throw error;
  }
}
