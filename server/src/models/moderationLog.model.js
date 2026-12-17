import mongoose from "mongoose";
import { COMMENT_STATUS, MODERATION_ACTIONS } from "../constants/comments.js";

const moderationLogSchema = new mongoose.Schema(
  {
    commentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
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
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: {
      type: String,
      enum: Object.values(MODERATION_ACTIONS),
      required: true,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    previousStatus: {
      type: String,
      enum: Object.values(COMMENT_STATUS),
      required: true,
    },
    nextStatus: {
      type: String,
      enum: Object.values(COMMENT_STATUS),
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

moderationLogSchema.index({ createdAt: -1 });

export const ModerationLog = mongoose.model("ModerationLog", moderationLogSchema);
