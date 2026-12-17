import mongoose from "mongoose";
import { SUBTITLE_LANGUAGES } from "../constants/courses.js";

const subtitleTrackSchema = new mongoose.Schema(
  {
    lang: {
      type: String,
      enum: SUBTITLE_LANGUAGES,
      required: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    assetKey: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const videoSourceSchema = new mongoose.Schema(
  {
    quality: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    assetKey: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const lessonSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Lesson title is required"],
      trim: true,
      maxlength: 160,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    order: {
      type: Number,
      required: true,
      min: 1,
    },
    durationSeconds: {
      type: Number,
      required: true,
      min: 1,
    },
    videoAssetKey: {
      type: String,
      required: true,
      trim: true,
    },
    isSampleAsset: {
      type: Boolean,
      default: true,
    },
    videoSources: {
      type: [videoSourceSchema],
      default: [],
    },
    subtitles: {
      type: [subtitleTrackSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.videoAssetKey;
        delete ret.__v;
        if (Array.isArray(ret.videoSources)) {
          ret.videoSources = ret.videoSources.map(({ quality, label }) => ({ quality, label }));
        }
        if (Array.isArray(ret.subtitles)) {
          ret.subtitles = ret.subtitles.map(({ lang, label }) => ({ lang, label }));
        }
        return ret;
      },
    },
  }
);

lessonSchema.index({ courseId: 1, order: 1 }, { unique: true });

export const Lesson = mongoose.model("Lesson", lessonSchema);
