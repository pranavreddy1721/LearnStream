import mongoose from "mongoose";
import { PLAN_CODES } from "../config/plans.js";

const planLimitsSchema = new mongoose.Schema(
  {
    maxQuality: { type: String, required: true },
    maxTrustedDevices: { type: Number, required: true, min: 1 },
    dailyDownloads: { type: Number, required: true, min: 0 },
    monthlyDownloads: { type: Number, required: true, min: 0 },
    liveMentorshipMinutes: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const subscriptionPlanSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      enum: PLAN_CODES,
      required: true,
      unique: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    tagline: {
      type: String,
      default: "",
      trim: true,
    },
    tierRank: {
      type: Number,
      required: true,
      min: 0,
    },
    priceInr: {
      type: Number,
      required: true,
      min: 0,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "INR",
    },
    durationDays: {
      type: Number,
      default: null,
    },
    features: {
      type: [String],
      default: [],
    },
    limits: {
      type: planLimitsSchema,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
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

export const SubscriptionPlan = mongoose.model("SubscriptionPlan", subscriptionPlanSchema);
