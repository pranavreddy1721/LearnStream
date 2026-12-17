import mongoose from "mongoose";
import { PLAN_CODES, SUBSCRIPTION_STATUS } from "../config/plans.js";

const userSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    planCode: {
      type: String,
      enum: PLAN_CODES,
      default: "free",
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(SUBSCRIPTION_STATUS),
      default: SUBSCRIPTION_STATUS.ACTIVE,
      required: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    scheduledDowngradePlanCode: {
      type: String,
      enum: [...PLAN_CODES, null],
      default: null,
    },
    lastExpiredPlanCode: {
      type: String,
      enum: [...PLAN_CODES, null],
      default: null,
    },
    expiredAt: {
      type: Date,
      default: null,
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

userSubscriptionSchema.index({ status: 1, expiresAt: 1 });

export const UserSubscription = mongoose.model("UserSubscription", userSubscriptionSchema);
