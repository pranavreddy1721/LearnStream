import mongoose from "mongoose";

const monthlyDownloadQuotaSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    monthKey: {
      type: String,
      required: true,
    },
    count: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

monthlyDownloadQuotaSchema.index({ userId: 1, monthKey: 1 }, { unique: true });

export const MonthlyDownloadQuota = mongoose.model(
  "MonthlyDownloadQuota",
  monthlyDownloadQuotaSchema
);
