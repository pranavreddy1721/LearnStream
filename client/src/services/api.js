import axios from "axios";
import {
  COLD_START_RETRY_DELAY_MS,
  DEFAULT_API_TIMEOUT_MS,
  delayWithSignal,
  isRetryableColdStartError,
} from "@/utils/requestRetry";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1";
const DEVICE_ID_STORAGE_KEY = "learnstream_device_id";

let inMemoryAccessToken = null;
let refreshPromise = null;
let onUnauthorizedCallback = null;

function getBrowserDeviceId() {
  try {
    let deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!deviceId) {
      deviceId =
        typeof window.crypto?.randomUUID === "function"
          ? window.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
    }
    return deviceId;
  } catch {
    return null;
  }
}

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function getSocketServerUrl() {
  return apiBaseUrl.replace(/\/api\/v1\/?$/, "");
}

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  timeout: DEFAULT_API_TIMEOUT_MS,
});

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  const deviceId = getBrowserDeviceId();
  if (deviceId) {
    config.headers["X-Device-Id"] = deviceId;
  }

  return config;
});

const SKIP_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/verify-email",
  "/auth/resend-verification",
  "/auth/login/verify-otp",
  "/auth/login/resend-otp",
];

export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = apiClient.post("/auth/refresh").finally(() => {
      refreshPromise = null;
    });
  }
  const refreshResponse = await refreshPromise;
  const nextToken = refreshResponse.data?.data?.accessToken || null;
  setAccessToken(nextToken);
  return nextToken;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (isRetryableColdStartError(error)) {
      originalRequest._coldStartRetry = true;
      await delayWithSignal(COLD_START_RETRY_DELAY_MS, originalRequest.signal);
      return apiClient(originalRequest);
    }

    const status = error.response?.status;
    const requestUrl = originalRequest?.url || "";

    const shouldSkip =
      !originalRequest ||
      originalRequest._retry ||
      status !== 401 ||
      SKIP_REFRESH_PATHS.some((path) => requestUrl.includes(path));

    if (shouldSkip) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      const nextToken = await refreshAccessToken();

      if (nextToken) {
        originalRequest.headers.Authorization = `Bearer ${nextToken}`;
      }

      return apiClient(originalRequest);
    } catch (refreshError) {
      setAccessToken(null);
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
      return Promise.reject(refreshError);
    }
  }
);

export async function checkApiHealth(signal) {
  const requestHealth = () =>
    apiClient.get("/health", {
      signal,
      validateStatus: (status) => status === 200 || status === 503,
    });

  let response = await requestHealth();
  if (response.status === 503 && !response.data?.data?.status) {
    await delayWithSignal(COLD_START_RETRY_DELAY_MS, signal);
    response = await requestHealth();
  }

  const payload = response.data;

  if (!payload?.data?.status || !payload?.data?.database) {
    throw new Error("Invalid health response from API");
  }

  return payload.data;
}

export function extractApiError(error, fallbackMessage = "Something went wrong. Please try again.") {
  const data = error.response?.data;
  const fieldErrors = {};

  if (Array.isArray(data?.errors)) {
    for (const item of data.errors) {
      if (item?.field && item?.message && !fieldErrors[item.field]) {
        fieldErrors[item.field] = item.message;
      }
    }
  }

  return {
    status: error.response?.status || 0,
    message: data?.message || error.message || fallbackMessage,
    fieldErrors,
  };
}
