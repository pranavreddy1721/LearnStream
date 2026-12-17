import mongoose from "mongoose";
import { PAYMENT_STATUS, PLAN_CODES } from "../config/plans.js";

const paymentTransactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    planCode: {
      type: String,
      enum: PLAN_CODES,
      required: true,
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
    gateway: {
      type: String,
      default: "razorpay_test",
    },
    razorpayOrderId: {
      type: String,
      required: true,
      unique: true,
    },
    razorpayPaymentId: {
      type: String,
      unique: true,
      sparse: true,
    },
    status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.CREATED,
      required: true,
    },
    failureReason: {
      type: String,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    processedWebhookEvents: {
      type: [String],
      default: [],
      select: false,
    },
    lastWebhookEventAt: {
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

paymentTransactionSchema.index({ userId: 1, createdAt: -1 });

export const PaymentTransaction = mongoose.model(
  "PaymentTransaction",
  paymentTransactionSchema
);
