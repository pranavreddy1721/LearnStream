import mongoose from "mongoose";
import { COMMENT_LANGUAGE_CODES, COMMENT_STATUS } from "../constants/comments.js";

const mentionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
  },
  { _id: false }
);

const translationCacheEntrySchema = new mongoose.Schema(
  {
    language: {
      type: String,
      enum: COMMENT_LANGUAGE_CODES,
      required: true,
    },
    translatedText: {
      type: String,
      required: true,
      maxlength: 4000,
    },
    provider: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    translatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const commentModerationEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
    },
    reason: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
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
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const commentSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      index: true,
    },
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lesson",
      default: null,
      index: true,
    },
    parentCommentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
      index: true,
    },
    rootCommentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
      index: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    authorSnapshot: {
      name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80,
      },
      avatarUrl: {
        type: String,
        default: null,
      },
      role: {
        type: String,
        default: "learner",
      },
    },
    authorLocation: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
    },
    content: {
      type: String,
      required: [true, "Comment content is required"],
      trim: true,
      minlength: [1, "Comment cannot be empty"],
      maxlength: [2000, "Comment cannot exceed 2000 characters"],
    },
    normalizedContentHash: {
      type: String,
      default: "",
      index: true,
    },
    mentions: {
      type: [mentionSchema],
      default: [],
    },
    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    dislikesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    repliesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    reportsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isEdited: {
      type: Boolean,
      default: false,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(COMMENT_STATUS),
      default: COMMENT_STATUS.ACTIVE,
      index: true,
    },
    translations: {
      type: [translationCacheEntrySchema],
      default: [],
    },
    moderationHistory: {
      type: [commentModerationEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.normalizedContentHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

commentSchema.index({ courseId: 1, lessonId: 1, parentCommentId: 1, createdAt: -1 });
commentSchema.index({ courseId: 1, lessonId: 1, parentCommentId: 1, likesCount: -1 });
commentSchema.index({ authorId: 1, createdAt: -1 });

export const Comment = mongoose.model("Comment", commentSchema);
