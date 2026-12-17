import mongoose from "mongoose";
import { LOGIN_STATUS } from "../constants/auth.js";

const loginHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(LOGIN_STATUS),
      required: true,
    },
    isNewDevice: {
      type: Boolean,
      default: false,
    },
    failureReason: {
      type: String,
      default: null,
    },
    ipAddress: {
      type: String,
      default: "Unknown",
    },
    approximateLocation: {
      type: String,
      default: "Unavailable",
    },
    deviceName: {
      type: String,
      default: "Unknown",
    },
    browser: {
      type: String,
      default: "Unknown",
    },
    os: {
      type: String,
      default: "Unknown",
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

loginHistorySchema.index({ userId: 1, createdAt: -1 });

export const LoginHistory = mongoose.model("LoginHistory", loginHistorySchema);
