import { env } from "../../config/env.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { extractRequestDevice } from "../../utils/device.js";
import { resolveUserTheme } from "../../utils/theme.js";
import { getAuthCookieOptions, parseDurationToMs } from "../../utils/token.js";
import {
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
  requestPasswordReset,
  resendEmailVerification,
  resendLoginOtp,
  resetUserPassword,
  updateUserThemePreference,
  verifyLoginOtp,
  verifyUserEmail,
} from "./auth.service.js";
import {
  getRecentLoginHistory,
  listTrustedDevices,
  revokeAllTrustedDevices,
  revokeTrustedDevice,
} from "./device.service.js";

const ACCESS_COOKIE_PATH = "/api/v1";
const REFRESH_COOKIE_PATH = "/api/v1/auth";
const DEFAULT_ACCESS_MS = 15 * 60 * 1000;
const DEFAULT_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

function setAuthCookies(res, accessToken, refreshToken) {
  const accessMaxAge = parseDurationToMs(env.jwtAccessExpiresIn, DEFAULT_ACCESS_MS);
  const refreshMaxAge = parseDurationToMs(env.jwtRefreshExpiresIn, DEFAULT_REFRESH_MS);

  res.cookie("accessToken", accessToken, getAuthCookieOptions(ACCESS_COOKIE_PATH, accessMaxAge));
  res.cookie("refreshToken", refreshToken, getAuthCookieOptions(REFRESH_COOKIE_PATH, refreshMaxAge));
}

function clearAuthCookies(res) {
  res.clearCookie("accessToken", getAuthCookieOptions(ACCESS_COOKIE_PATH));
  res.clearCookie("refreshToken", getAuthCookieOptions(REFRESH_COOKIE_PATH));
}

export function createAuthController(mailService) {
  async function register(req, res) {
    const { user, theme, accessToken, refreshToken, verificationExpiresAt } = await registerUser(
      req.body,
      mailService
    );
    setAuthCookies(res, accessToken, refreshToken);

    res.status(201).json(
      new ApiResponse(
        201,
        {
          user,
          theme,
          accessToken,
          verificationRequired: true,
          verificationExpiresAt,
        },
        "Account registered. Please check your email for the verification code."
      )
    );
  }

  async function verifyEmail(req, res) {
    const { user } = await verifyUserEmail(req.body);
    res.status(200).json(new ApiResponse(200, { user }, "Email address verified successfully"));
  }

  async function resendVerification(req, res) {
    const result = await resendEmailVerification(req.body, mailService);
    res.status(200).json(
      new ApiResponse(
        200,
        result,
        "If an unverified account exists for this email, a verification code has been sent."
      )
    );
  }

  async function login(req, res) {
    const device = extractRequestDevice(req, req.body.deviceName);
    const result = await loginUser({ ...req.body, device }, mailService);

    if (result.requiresOtp) {
      return res.status(200).json(
        new ApiResponse(
          200,
          {
            requiresOtp: true,
            challengeToken: result.challengeToken,
            otpExpiresAt: result.otpExpiresAt,
            device: result.device,
          },
          "New device detected. Please enter the verification code sent to your email."
        )
      );
    }

    setAuthCookies(res, result.accessToken, result.refreshToken);
    return res.status(200).json(
      new ApiResponse(
        200,
        {
          requiresOtp: false,
          user: result.user,
          theme: result.theme,
          accessToken: result.accessToken,
        },
        "Login successful"
      )
    );
  }

  async function verifyLoginOtpHandler(req, res) {
    const device = extractRequestDevice(req, req.body.deviceName);
    const { user, theme, accessToken, refreshToken, deviceTrusted } = await verifyLoginOtp({
      ...req.body,
      device,
    });

    setAuthCookies(res, accessToken, refreshToken);

    res.status(200).json(
      new ApiResponse(
        200,
        {
          user,
          theme,
          accessToken,
          deviceTrusted,
        },
        "Device verified and login completed"
      )
    );
  }

  async function resendLoginOtpHandler(req, res) {
    const device = extractRequestDevice(req);
    const result = await resendLoginOtp({ ...req.body, device }, mailService);

    res
      .status(200)
      .json(new ApiResponse(200, result, "A new login verification code has been sent"));
  }

  async function refresh(req, res) {
    const { user, theme, accessToken, refreshToken } = await refreshUserSession(
      req.cookies?.refreshToken
    );
    setAuthCookies(res, accessToken, refreshToken);

    res
      .status(200)
      .json(new ApiResponse(200, { user, theme, accessToken }, "Session refreshed successfully"));
  }

  async function logout(req, res) {
    await logoutUser(req.user._id);
    clearAuthCookies(res);

    res.status(200).json(new ApiResponse(200, null, "Logged out successfully"));
  }

  function getCurrentUser(req, res) {
    const user = req.user.toJSON();
    res.status(200).json(
      new ApiResponse(
        200,
        { user, theme: resolveUserTheme(user.themePreference) },
        "Authenticated user"
      )
    );
  }

  async function updateTheme(req, res) {
    const result = await updateUserThemePreference(req.user._id, req.body.themePreference);
    res
      .status(200)
      .json(new ApiResponse(200, result, "Theme preference updated successfully"));
  }

  async function getTrustedDevices(req, res) {
    const currentDevice = extractRequestDevice(req);
    const devices = await listTrustedDevices(req.user._id, currentDevice.fingerprintHash);

    res
      .status(200)
      .json(new ApiResponse(200, { devices }, "Trusted devices retrieved successfully"));
  }

  async function revokeDevice(req, res) {
    const device = await revokeTrustedDevice(req.user._id, req.params.deviceId);
    res.status(200).json(new ApiResponse(200, { device }, "Trusted device removed"));
  }

  async function revokeAllDevices(req, res) {
    const result = await revokeAllTrustedDevices(req.user._id);
    res
      .status(200)
      .json(new ApiResponse(200, result, "All trusted devices have been revoked"));
  }

  async function getLoginHistory(req, res) {
    const history = await getRecentLoginHistory(req.user._id, req.query.limit);
    res
      .status(200)
      .json(new ApiResponse(200, { history }, "Login history retrieved successfully"));
  }

  async function forgotPassword(req, res) {
    const device = extractRequestDevice(req);
    const result = await requestPasswordReset(
      { email: req.body.email, requestedIp: device.ipAddress },
      mailService
    );
    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          result,
          "If an account exists for this email, a password reset link has been sent."
        )
      );
  }

  async function resetPassword(req, res) {
    const result = await resetUserPassword(req.body);
    clearAuthCookies(res);
    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          result,
          "Password has been reset successfully. Please sign in with your new password."
        )
      );
  }

  return {
    register,
    verifyEmail,
    resendVerification,
    login,
    verifyLoginOtpHandler,
    resendLoginOtpHandler,
    refresh,
    logout,
    getCurrentUser,
    updateTheme,
    getTrustedDevices,
    revokeDevice,
    revokeAllDevices,
    getLoginHistory,
    forgotPassword,
    resetPassword,
  };
}
