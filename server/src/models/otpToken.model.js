import mongoose from "mongoose";
import { AUTH_SECURITY, OTP_PURPOSES } from "../constants/auth.js";

const otpTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: Object.values(OTP_PURPOSES),
      required: true,
    },
    codeHash: {
      type: String,
      required: true,
      select: false,
    },
    deviceFingerprint: {
      type: String,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: AUTH_SECURITY.OTP_MAX_ATTEMPTS,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

otpTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });
otpTokenSchema.index({ userId: 1, purpose: 1, sentAt: -1 });

export const OtpToken = mongoose.model("OtpToken", otpTokenSchema);
