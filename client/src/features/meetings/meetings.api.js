import { apiClient } from "@/services/api";

export async function fetchMyMeetings(signal) {
  const response = await apiClient.get("/meetings", { signal });
  return response.data;
}

export async function createMeeting(payload) {
  const response = await apiClient.post("/meetings", payload);
  return response.data;
}

export async function fetchMeetingDetails(meetingId, signal) {
  const response = await apiClient.get(`/meetings/${meetingId}`, { signal });
  return response.data;
}

export async function fetchMeetingIceServers(meetingId, signal) {
  const response = await apiClient.get(`/meetings/${meetingId}/ice-servers`, { signal });
  return response.data;
}

export async function updateMeetingSettings(meetingId, payload) {
  const response = await apiClient.patch(`/meetings/${meetingId}/settings`, payload);
  return response.data;
}

export async function endMeetingById(meetingId) {
  const response = await apiClient.post(`/meetings/${meetingId}/end`);
  return response.data;
}

export function parseMeetingIdInput(rawInput) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) {
    return "";
  }

  const codeMatch = /(ls-[a-z0-9]{4}-[a-z0-9]{4})/i.exec(trimmed);
  if (codeMatch) {
    return codeMatch[1].toLowerCase();
  }

  return trimmed.toLowerCase();
}

export function getShareableMeetingUrl(meetingId) {
  if (typeof window === "undefined") {
    return `/meetings/${meetingId}`;
  }
  return `${window.location.origin}/meetings/${meetingId}`;
}
