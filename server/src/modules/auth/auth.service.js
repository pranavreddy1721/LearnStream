import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { AUTH_SECURITY, LOGIN_STATUS, OTP_PURPOSES } from "../../constants/auth.js";
import { PasswordResetToken } from "../../models/passwordResetToken.model.js";
import { User } from "../../models/user.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { resolveUserTheme } from "../../utils/theme.js";
import {
  hashToken,
  signAccessToken,
  signLoginChallengeToken,
  signRefreshToken,
  timingSafeTokenMatch,
  verifyLoginChallengeToken,
  verifyRefreshToken,
} from "../../utils/token.js";
import {
  findActiveTrustedDevice,
  recordLoginEvent,
  touchTrustedDevice,
  upsertTrustedDevice,
} from "./device.service.js";
import { issueOtp, verifyOtpCode } from "./otp.service.js";

async function issueAuthSession(user) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  user.refreshTokenHash = hashToken(refreshToken);
  await user.save({ validateBeforeSave: false });

  return {
    user: user.toJSON(),
    theme: resolveUserTheme(user.themePreference),
    accessToken,
    refreshToken,
  };
}

export async function registerUser({ name, email, password }, mailService) {
  const existingUser = await User.exists({ email });
  if (existingUser) {
    throw new ApiError(409, "An account with this email already exists");
  }

  const user = new User({ name, email, password, isEmailVerified: false });
  await user.save();

  let expiresAt;
  try {
    ({ expiresAt } = await issueOtp({
      user,
      purpose: OTP_PURPOSES.EMAIL_VERIFICATION,
      mailService,
      enforceCooldown: false,
    }));
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }

  const session = await issueAuthSession(user);
  return {
    ...session,
    verificationExpiresAt: expiresAt,
  };
}

export async function verifyUserEmail({ email, otp }) {
  const user = await User.findOne({ email });
  if (!user) {
    throw new ApiError(400, "Invalid verification request");
  }

  if (user.isEmailVerified) {
    throw new ApiError(400, "Email address is already verified");
  }

  await verifyOtpCode({
    userId: user._id,
    purpose: OTP_PURPOSES.EMAIL_VERIFICATION,
    otp,
  });

  user.isEmailVerified = true;
  user.emailVerifiedAt = new Date();
  await user.save({ validateBeforeSave: false });

  return { user: user.toJSON() };
}

export async function resendEmailVerification({ email }, mailService) {
  const user = await User.findOne({ email });
  if (!user) {
    return { sent: true };
  }

  if (user.isEmailVerified) {
    throw new ApiError(400, "Email address is already verified");
  }

  const { expiresAt } = await issueOtp({
    user,
    purpose: OTP_PURPOSES.EMAIL_VERIFICATION,
    mailService,
    enforceCooldown: true,
  });

  return { sent: true, expiresAt };
}

export async function loginUser({ email, password, device }, mailService) {
  const user = await User.findOne({ email }).select("+password +failedLoginAttempts +lockUntil");

  if (!user || !user.isActive) {
    throw new ApiError(401, "Invalid email or password");
  }

  const now = Date.now();
  if (user.lockUntil && user.lockUntil.getTime() > now) {
    await recordLoginEvent({
      userId: user._id,
      status: LOGIN_STATUS.LOCKED,
      failureReason: "account_locked",
      device,
    });
    throw new ApiError(401, "Invalid email or password");
  }

  if (user.lockUntil && user.lockUntil.getTime() <= now) {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= AUTH_SECURITY.MAX_FAILED_LOGIN_ATTEMPTS) {
      user.lockUntil = new Date(now + AUTH_SECURITY.LOGIN_LOCK_DURATION_MS);
    }
    await user.save({ validateBeforeSave: false });

    await recordLoginEvent({
      userId: user._id,
      status: LOGIN_STATUS.FAILED,
      failureReason: "invalid_password",
      device,
    });
    throw new ApiError(401, "Invalid email or password");
  }

  if (user.failedLoginAttempts > 0 || user.lockUntil) {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save({ validateBeforeSave: false });
  }

  if (!user.isEmailVerified) {
    await recordLoginEvent({
      userId: user._id,
      status: LOGIN_STATUS.FAILED,
      failureReason: "email_unverified",
      device,
    });
    throw new ApiError(403, "Please verify your email address before logging in");
  }

  const trustedDevice = await findActiveTrustedDevice(user._id, device.fingerprintHash);

  if (trustedDevice) {
    await touchTrustedDevice(trustedDevice, device);
    await recordLoginEvent({
      userId: user._id,
      status: LOGIN_STATUS.SUCCESS,
      isNewDevice: false,
      device,
    });

    const session = await issueAuthSession(user);
    return {
      requiresOtp: false,
      ...session,
    };
  }

  const { expiresAt } = await issueOtp({
    user,
    purpose: OTP_PURPOSES.LOGIN_OTP,
    device,
    mailService,
    enforceCooldown: true,
  });

  await recordLoginEvent({
    userId: user._id,
    status: LOGIN_STATUS.OTP_REQUIRED,
    isNewDevice: true,
    device,
  });

  const challengeToken = signLoginChallengeToken(user, device.fingerprintHash);

  return {
    requiresOtp: true,
    challengeToken,
    otpExpiresAt: expiresAt,
    device: {
      deviceName: device.deviceName,
      browser: device.browser,
      os: device.os,
      approximateLocation: device.approximateLocation,
    },
  };
}

async function resolveLoginChallenge(challengeToken, device) {
  let decoded;
  try {
    decoded = verifyLoginChallengeToken(challengeToken);
  } catch {
    throw new ApiError(401, "Invalid or expired login challenge");
  }

  if (decoded.deviceFingerprint !== device.fingerprintHash) {
    throw new ApiError(401, "Login challenge does not match this device");
  }

  const user = await User.findById(decoded.sub);
  if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
    throw new ApiError(401, "Invalid or expired login challenge");
  }

  return user;
}

export async function verifyLoginOtp({ challengeToken, otp, trustDevice, device }) {
  const user = await resolveLoginChallenge(challengeToken, device);

  try {
    await verifyOtpCode({
      userId: user._id,
      purpose: OTP_PURPOSES.LOGIN_OTP,
      otp,
      deviceFingerprint: device.fingerprintHash,
    });
  } catch (error) {
    await recordLoginEvent({
      userId: user._id,
      status: LOGIN_STATUS.FAILED,
      isNewDevice: true,
      failureReason: "invalid_login_otp",
      device,
    });
    throw error;
  }

  if (trustDevice !== false) {
    await upsertTrustedDevice(user._id, device);
  }

  await recordLoginEvent({
    userId: user._id,
    status: LOGIN_STATUS.SUCCESS,
    isNewDevice: true,
    device,
  });

  const session = await issueAuthSession(user);
  return {
    ...session,
    deviceTrusted: trustDevice !== false,
  };
}

export async function resendLoginOtp({ challengeToken, device }, mailService) {
  const user = await resolveLoginChallenge(challengeToken, device);

  const { expiresAt } = await issueOtp({
    user,
    purpose: OTP_PURPOSES.LOGIN_OTP,
    device,
    mailService,
    enforceCooldown: true,
  });

  return { expiresAt };
}

export async function refreshUserSession(refreshToken) {
  if (!refreshToken) {
    throw new ApiError(401, "Refresh token is required");
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw new ApiError(401, "Invalid or expired refresh token");
  }

  const user = await User.findById(decoded.sub).select("+refreshTokenHash");
  if (!user || !user.isActive) {
    throw new ApiError(401, "Account is unavailable or deactivated");
  }

  const hasValidVersion =
    typeof decoded.tokenVersion === "number" && decoded.tokenVersion === user.tokenVersion;

  if (!hasValidVersion || !timingSafeTokenMatch(refreshToken, user.refreshTokenHash)) {
    user.refreshTokenHash = null;
    user.tokenVersion += 1;
    await user.save({ validateBeforeSave: false });
    throw new ApiError(401, "Invalid or expired refresh token");
  }

  return issueAuthSession(user);
}

export async function logoutUser(userId) {
  await User.findByIdAndUpdate(userId, {
    $set: { refreshTokenHash: null },
    $inc: { tokenVersion: 1 },
  });
}

export async function updateUserThemePreference(userId, themePreference) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { themePreference } },
    { returnDocument: "after", runValidators: true }
  );

  if (!user) {
    throw new ApiError(404, "User account not found");
  }

  return {
    user: user.toJSON(),
    theme: resolveUserTheme(user.themePreference),
  };
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function requestPasswordReset({ email, requestedIp = "Unknown" }, mailService) {
  const user = await User.findOne({ email, isActive: true });
  if (!user) {
    return { accepted: true };
  }

  const recentToken = await PasswordResetToken.findOne({
    userId: user._id,
    usedAt: null,
  }).sort({ sentAt: -1 });

  // Prevent email flooding during cooldown without disclosing whether the email exists
  if (
    recentToken &&
    Date.now() - recentToken.sentAt.getTime() < AUTH_SECURITY.PASSWORD_RESET_COOLDOWN_MS
  ) {
    return { accepted: true };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + AUTH_SECURITY.PASSWORD_RESET_EXPIRES_IN_MS);

  await PasswordResetToken.updateMany(
    { userId: user._id, usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  const resetDoc = await PasswordResetToken.create({
    userId: user._id,
    tokenHash,
    expiresAt,
    sentAt: new Date(),
    requestedIp,
  });

  const resetUrl = `${env.clientUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await mailService.sendMail({
      to: user.email,
      subject: "Reset your LearnStream password",
      text: [
        `Hi ${user.name},`,
        "",
        "We received a request to reset your LearnStream password.",
        `Open this single-use link within 15 minutes to choose a new password: ${resetUrl}`,
        "",
        "If you did not request a password reset, you can safely ignore this email.",
      ].join("\n"),
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
          <h2 style="margin-bottom: 8px;">Reset your LearnStream password</h2>
          <p>Hi ${escapeHtml(user.name)},</p>
          <p>Click the button below within <strong>15 minutes</strong> to set a new password:</p>
          <p style="margin: 20px 0;">
            <a href="${resetUrl}" style="display:inline-block;background:#4935c9;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
              Reset Password
            </a>
          </p>
          <p style="font-size:12px;color:#475569;">This link works once and automatically revokes all existing sessions.</p>
        </div>
      `,
    });
  } catch (error) {
    await PasswordResetToken.deleteOne({ _id: resetDoc._id });
    throw error;
  }

  return { accepted: true };
}

export async function resetUserPassword({ token, password }) {
  const tokenHash = hashToken(token);
  const now = new Date();

  const claimed = await PasswordResetToken.findOneAndUpdate(
    {
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { returnDocument: "after" }
  );

  if (!claimed) {
    throw new ApiError(400, "Invalid or expired password reset link");
  }

  const user = await User.findById(claimed.userId).select(
    "+password +refreshTokenHash +failedLoginAttempts +lockUntil"
  );

  if (!user || !user.isActive) {
    throw new ApiError(400, "Invalid or expired password reset link");
  }

  user.password = password;
  user.refreshTokenHash = null;
  user.tokenVersion += 1;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  await PasswordResetToken.updateMany(
    { userId: user._id, usedAt: null },
    { $set: { usedAt: now } }
  );

  return { reset: true };
}
