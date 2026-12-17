import mongoose from "mongoose";

const downloadQuotaSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    dayKey: {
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

downloadQuotaSchema.index({ userId: 1, dayKey: 1 }, { unique: true });

export const DownloadQuota = mongoose.model("DownloadQuota", downloadQuotaSchema);
