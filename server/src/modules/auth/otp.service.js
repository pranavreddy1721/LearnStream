import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { AUTH_SECURITY, OTP_PURPOSES } from "../../constants/auth.js";
import { OtpToken } from "../../models/otpToken.model.js";
import { ApiError } from "../../utils/ApiError.js";

const OTP_BCRYPT_ROUNDS = 10;

export function generateNumericOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function issueOtp({
  user,
  purpose,
  device = null,
  mailService,
  enforceCooldown = true,
}) {
  if (enforceCooldown) {
    const cooldownFilter = {
      userId: user._id,
      purpose,
      verifiedAt: null,
      ...(device?.fingerprintHash ? { deviceFingerprint: device.fingerprintHash } : {}),
    };

    const latestOtp = await OtpToken.findOne(cooldownFilter).sort({ sentAt: -1 });

    if (latestOtp) {
      const elapsedMs = Date.now() - latestOtp.sentAt.getTime();
      if (elapsedMs < AUTH_SECURITY.OTP_RESEND_COOLDOWN_MS) {
        const waitSeconds = Math.ceil((AUTH_SECURITY.OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        throw new ApiError(
          429,
          `Please wait ${waitSeconds} seconds before requesting another verification code`
        );
      }
    }
  }

  await OtpToken.updateMany(
    { userId: user._id, purpose, usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  const otp = generateNumericOtp();
  const codeHash = await bcrypt.hash(otp, OTP_BCRYPT_ROUNDS);
  const expiresAt = new Date(Date.now() + AUTH_SECURITY.OTP_EXPIRES_IN_MS);

  const otpDoc = await OtpToken.create({
    userId: user._id,
    purpose,
    codeHash,
    deviceFingerprint: device?.fingerprintHash ?? null,
    expiresAt,
  });

  const expiresMinutes = Math.round(AUTH_SECURITY.OTP_EXPIRES_IN_MS / 60000);

  try {
    if (purpose === OTP_PURPOSES.EMAIL_VERIFICATION) {
      await mailService.sendVerificationOtpEmail({
        to: user.email,
        name: user.name,
        otp,
        expiresMinutes,
      });
    } else {
      await mailService.sendLoginOtpEmail({
        to: user.email,
        name: user.name,
        otp,
        deviceName: device?.deviceName || "Unknown device",
        approximateLocation: device?.approximateLocation || "Unavailable",
        expiresMinutes,
      });
    }
  } catch (error) {
    // Remove unsent OTP so failed SMTP delivery does not trigger a false cooldown
    await OtpToken.deleteOne({ _id: otpDoc._id });
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(503, "Unable to deliver verification email. Please try again shortly.");
  }

  return { expiresAt };
}

export async function verifyOtpCode({ userId, purpose, otp, deviceFingerprint = null }) {
  const otpDoc = await OtpToken.findOne({
    userId,
    purpose,
    usedAt: null,
  })
    .select("+codeHash")
    .sort({ sentAt: -1 });

  if (!otpDoc) {
    throw new ApiError(400, "No active verification code found. Please request a new code.");
  }

  if (otpDoc.expiresAt.getTime() <= Date.now()) {
    otpDoc.usedAt = new Date();
    await otpDoc.save();
    throw new ApiError(400, "Verification code has expired. Please request a new one.");
  }

  if (deviceFingerprint && otpDoc.deviceFingerprint !== deviceFingerprint) {
    throw new ApiError(401, "Verification code does not match this device");
  }

  if (otpDoc.attempts >= otpDoc.maxAttempts) {
    otpDoc.usedAt = new Date();
    await otpDoc.save();
    throw new ApiError(429, "Too many invalid verification attempts. Please request a new code.");
  }

  const isMatch = await bcrypt.compare(otp, otpDoc.codeHash);
  if (!isMatch) {
    const updatedOtp = await OtpToken.findOneAndUpdate(
      { _id: otpDoc._id, usedAt: null },
      { $inc: { attempts: 1 } },
      { returnDocument: "after" }
    );

    const attemptCount = updatedOtp?.attempts ?? otpDoc.attempts + 1;
    if (attemptCount >= otpDoc.maxAttempts) {
      await OtpToken.updateOne(
        { _id: otpDoc._id, usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      throw new ApiError(429, "Too many invalid verification attempts. Please request a new code.");
    }

    throw new ApiError(400, "Invalid verification code");
  }

  const now = new Date();
  const claimed = await OtpToken.findOneAndUpdate(
    { _id: otpDoc._id, usedAt: null },
    { $set: { usedAt: now, verifiedAt: now } },
    { returnDocument: "after" }
  );

  if (!claimed) {
    throw new ApiError(400, "No active verification code found. Please request a new code.");
  }

  return true;
}
