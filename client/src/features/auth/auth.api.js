import { apiClient } from "@/services/api";

export async function registerAccount(payload) {
  const response = await apiClient.post("/auth/register", payload);
  return response.data;
}

export async function verifyEmailOtp(payload) {
  const response = await apiClient.post("/auth/verify-email", payload);
  return response.data;
}

export async function resendVerificationOtp(payload) {
  const response = await apiClient.post("/auth/resend-verification", payload);
  return response.data;
}

export async function loginAccount(payload) {
  const response = await apiClient.post("/auth/login", payload);
  return response.data;
}

export async function verifyDeviceLoginOtp(payload) {
  const response = await apiClient.post("/auth/login/verify-otp", payload);
  return response.data;
}

export async function resendDeviceLoginOtp(payload) {
  const response = await apiClient.post("/auth/login/resend-otp", payload);
  return response.data;
}

export async function fetchCurrentUser(signal) {
  const response = await apiClient.get("/auth/me", { signal });
  return response.data;
}

export async function logoutAccount() {
  const response = await apiClient.post("/auth/logout");
  return response.data;
}

export async function fetchTrustedDevices(signal) {
  const response = await apiClient.get("/auth/devices", { signal });
  return response.data;
}

export async function revokeTrustedDeviceById(deviceId) {
  const response = await apiClient.delete(`/auth/devices/${deviceId}`);
  return response.data;
}

export async function revokeAllTrustedDevicesRequest() {
  const response = await apiClient.delete("/auth/devices");
  return response.data;
}

export async function fetchLoginHistory(limit = 20, signal) {
  const response = await apiClient.get("/auth/login-history", {
    params: { limit },
    signal,
  });
  return response.data;
}

export async function updateThemePreferenceRequest(themePreference) {
  const response = await apiClient.patch("/auth/theme", { themePreference });
  return response.data;
}

export async function forgotPasswordRequest(payload) {
  const response = await apiClient.post("/auth/forgot-password", payload);
  return response.data;
}

export async function resetPasswordRequest(payload) {
  const response = await apiClient.post("/auth/reset-password", payload);
  return response.data;
}
