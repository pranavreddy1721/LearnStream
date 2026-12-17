import mongoose from "mongoose";
import { PLAN_CODES } from "../config/plans.js";
import { COURSE_CATEGORIES, COURSE_LEVELS } from "../constants/courses.js";

const instructorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    bio: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
  },
  { _id: false }
);

const courseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Course title is required"],
      trim: true,
      minlength: 3,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    subtitle: {
      type: String,
      default: "",
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      required: [true, "Course description is required"],
      trim: true,
      maxlength: 2000,
    },
    category: {
      type: String,
      enum: COURSE_CATEGORIES,
      required: true,
      index: true,
    },
    level: {
      type: String,
      enum: COURSE_LEVELS,
      default: "beginner",
    },
    requiredPlan: {
      type: String,
      enum: PLAN_CODES,
      default: "free",
      index: true,
    },
    thumbnailUrl: {
      type: String,
      required: true,
      trim: true,
    },
    instructor: {
      type: instructorSchema,
      required: true,
    },
    lessonsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalDurationSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
    isPublished: {
      type: Boolean,
      default: true,
      index: true,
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

courseSchema.index({ isPublished: 1, category: 1 });
courseSchema.index({ title: "text", description: "text", category: "text" });

export const Course = mongoose.model("Course", courseSchema);
