import mongoose from "mongoose";

const trustedDeviceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    fingerprintHash: {
      type: String,
      required: true,
      select: false,
    },
    deviceName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    browser: {
      type: String,
      default: "Unknown",
      trim: true,
    },
    os: {
      type: String,
      default: "Unknown",
      trim: true,
    },
    ipAddress: {
      type: String,
      default: "Unknown",
    },
    approximateLocation: {
      type: String,
      default: "Unavailable",
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.fingerprintHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

trustedDeviceSchema.index({ userId: 1, fingerprintHash: 1 }, { unique: true });

export const TrustedDevice = mongoose.model("TrustedDevice", trustedDeviceSchema);
