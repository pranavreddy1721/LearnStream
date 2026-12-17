import mongoose from "mongoose";
import { DOWNLOAD_STATUS, PLAN_CODES } from "../config/plans.js";

const downloadRecordSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lesson",
      required: true,
    },
    planCode: {
      type: String,
      enum: PLAN_CODES,
      required: true,
    },
    dayKey: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(DOWNLOAD_STATUS),
      default: DOWNLOAD_STATUS.PENDING,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    fileSizeBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    bytesTransferred: {
      type: Number,
      default: 0,
      min: 0,
    },
    retryCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    failureReason: {
      type: String,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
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

downloadRecordSchema.index({ userId: 1, lessonId: 1, dayKey: 1 }, { unique: true });
downloadRecordSchema.index({ userId: 1, createdAt: -1 });

export const DownloadRecord = mongoose.model("DownloadRecord", downloadRecordSchema);
