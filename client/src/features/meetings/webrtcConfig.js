const DEFAULT_STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export function getIceServersConfig(rawEnv = import.meta.env?.VITE_WEBRTC_ICE_SERVERS) {
  if (!rawEnv) {
    return DEFAULT_STUN_SERVERS;
  }

  try {
    const parsed = JSON.parse(rawEnv);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore malformed custom ICE config and fall back to public STUN servers
  }

  return DEFAULT_STUN_SERVERS;
}

export function formatMeetingDuration(startedAtIso, nowMs) {
  if (!startedAtIso) {
    return "00:00";
  }

  const startedMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startedMs)) {
    return "00:00";
  }

  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;

  const pad = (val) => String(val).padStart(2, "0");
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}

export function mapMediaError(error) {
  if (!error) {
    return "Unable to access camera or microphone.";
  }

  if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
    return "Camera or microphone permission was denied. You can still join without media and update browser permissions anytime.";
  }
  if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
    return "No camera or microphone was detected on this device. Joining in listen/view mode.";
  }
  if (error.name === "NotReadableError" || error.name === "TrackStartError") {
    return "Camera or microphone is already in use by another application.";
  }
  if (error.name === "OverconstrainedError") {
    return "Selected camera does not support the requested configuration.";
  }

  return error.message || "Media device unavailable.";
}
