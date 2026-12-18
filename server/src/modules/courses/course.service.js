import mongoose from "mongoose";
import { hasPlanAccess, isVideoQualityAllowed } from "../../config/plans.js";
import { COURSE_CATEGORIES } from "../../constants/courses.js";
import { Course } from "../../models/course.model.js";
import { CourseProgress } from "../../models/courseProgress.model.js";
import { Lesson } from "../../models/lesson.model.js";
import { ApiError } from "../../utils/ApiError.js";
import {
  ensureSubscriptionAccess,
  resolveEffectiveSubscription,
} from "../subscriptions/subscription.service.js";

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function summarizeProgress(progressDoc) {
  if (!progressDoc) {
    return {
      lastLessonId: null,
      completedLessonsCount: 0,
      completionPercentage: 0,
      lastWatchedAt: null,
    };
  }

  return {
    lastLessonId: progressDoc.lastLessonId?.toString() || null,
    completedLessonsCount: progressDoc.completedLessonsCount || 0,
    completionPercentage: progressDoc.completionPercentage || 0,
    lastWatchedAt: progressDoc.lastWatchedAt || null,
  };
}

function recalculateCourseCompletion(progressDoc, validLessonIds) {
  const validSet = new Set(validLessonIds.map((id) => id.toString()));
  const completedCount = progressDoc.lessonProgress.filter(
    (entry) => entry.completed && validSet.has(entry.lessonId.toString())
  ).length;

  progressDoc.completedLessonsCount = completedCount;
  progressDoc.completionPercentage =
    validSet.size > 0 ? Math.min(100, Math.round((completedCount / validSet.size) * 100)) : 0;
}

export async function listCourses(query, userId = null) {
  const { category, level, search, page, limit } = query;
  const filter = { isPublished: true };

  if (category) {
    filter.category = category;
  }
  if (level) {
    filter.level = level;
  }
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { title: pattern },
      { subtitle: pattern },
      { description: pattern },
      { category: pattern },
      { "instructor.name": pattern },
    ];
  }

  const skip = (page - 1) * limit;
  const [courses, total] = await Promise.all([
    Course.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit),
    Course.countDocuments(filter),
  ]);

  const progressMap = new Map();
  let effectivePlanCode = "free";
  if (userId) {
    const effectiveSub = await resolveEffectiveSubscription(userId);
    effectivePlanCode = effectiveSub.planCode;
    if (courses.length > 0) {
      const courseIds = courses.map((course) => course._id);
      const progressDocs = await CourseProgress.find({
        userId,
        courseId: { $in: courseIds },
      });
      for (const doc of progressDocs) {
        progressMap.set(doc.courseId.toString(), summarizeProgress(doc));
      }
    }
  }

  const enrichedCourses = courses.map((course) => {
    const json = course.toJSON();
    json.hasAccess = hasPlanAccess(effectivePlanCode, course.requiredPlan || "free");
    if (userId) {
      json.progress = progressMap.get(course._id.toString()) || summarizeProgress(null);
    }
    return json;
  });

  return {
    courses: enrichedCourses,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    categories: COURSE_CATEGORIES,
  };
}

export async function getCourseDetails(slugOrId, userId = null) {
  const filter = mongoose.isValidObjectId(slugOrId)
    ? { _id: slugOrId, isPublished: true }
    : { slug: String(slugOrId).toLowerCase(), isPublished: true };

  const course = await Course.findOne(filter);
  if (!course) {
    throw new ApiError(404, "Course not found");
  }

  const [lessons, progressDoc, effectiveSub] = await Promise.all([
    Lesson.find({ courseId: course._id }).sort({ order: 1 }),
    userId ? CourseProgress.findOne({ userId, courseId: course._id }) : Promise.resolve(null),
    userId ? resolveEffectiveSubscription(userId) : Promise.resolve(null),
  ]);

  const effectivePlanCode = effectiveSub?.planCode || "free";
  const maxAllowedQuality = effectiveSub?.plan?.limits?.maxQuality || "480p";
  const courseJson = course.toJSON();
  courseJson.hasAccess = hasPlanAccess(effectivePlanCode, course.requiredPlan || "free");
  courseJson.maxAllowedQuality = maxAllowedQuality;

  const lessonProgressById = new Map();
  if (progressDoc) {
    for (const entry of progressDoc.lessonProgress) {
      lessonProgressById.set(entry.lessonId.toString(), entry);
    }
  }

  const lessonsWithProgress = lessons.map((lesson) => {
    const item = lesson.toJSON();
    if (Array.isArray(item.videoSources)) {
      item.videoSources = item.videoSources.map((source) => ({
        ...source,
        allowed: isVideoQualityAllowed(source.quality, maxAllowedQuality),
      }));
    }
    const entry = lessonProgressById.get(lesson._id.toString());
    item.progress = entry
      ? {
          lastPositionSeconds: entry.lastPositionSeconds,
          completed: entry.completed,
          completedAt: entry.completedAt,
        }
      : {
          lastPositionSeconds: 0,
          completed: false,
          completedAt: null,
        };
    return item;
  });

  return {
    course: courseJson,
    lessons: lessonsWithProgress,
    progress: summarizeProgress(progressDoc),
  };
}

export async function getCourseProgressForUser(userId, courseId) {
  if (!mongoose.isValidObjectId(courseId)) {
    throw new ApiError(400, "Invalid course ID");
  }

  const course = await Course.findOne({ _id: courseId, isPublished: true }).select("_id");
  if (!course) {
    throw new ApiError(404, "Course not found");
  }

  const progressDoc = await CourseProgress.findOne({ userId, courseId: course._id });
  if (!progressDoc) {
    return {
      courseId: course._id.toString(),
      ...summarizeProgress(null),
      lessonProgress: [],
    };
  }

  return progressDoc.toJSON();
}

async function resolveCourseAndLesson(courseId, lessonId, userId) {
  if (!mongoose.isValidObjectId(courseId)) {
    throw new ApiError(400, "Invalid course ID");
  }
  if (!mongoose.isValidObjectId(lessonId)) {
    throw new ApiError(400, "Invalid lesson ID");
  }

  const [course, lesson, allCourseLessons] = await Promise.all([
    Course.findOne({ _id: courseId, isPublished: true }).select("_id requiredPlan"),
    Lesson.findOne({ _id: lessonId, courseId }),
    Lesson.find({ courseId }).select("_id"),
  ]);

  if (!course || !lesson) {
    throw new ApiError(404, "Course or lesson not found");
  }

  if (userId) {
    await ensureSubscriptionAccess(userId, course.requiredPlan || "free");
  }

  return {
    course,
    lesson,
    lessonIds: allCourseLessons.map((item) => item._id),
  };
}

export async function updateLessonProgress({
  userId,
  courseId,
  lessonId,
  positionSeconds,
  durationSeconds,
  completed,
}) {
  const { lesson, lessonIds } = await resolveCourseAndLesson(courseId, lessonId, userId);
  const effectiveDuration =
    durationSeconds && durationSeconds > 0 ? durationSeconds : lesson.durationSeconds;
  const clampedPosition = Math.min(Math.max(0, positionSeconds), effectiveDuration);

  let progressDoc = await CourseProgress.findOne({ userId, courseId });
  if (!progressDoc) {
    progressDoc = new CourseProgress({ userId, courseId, lessonProgress: [] });
  }

  const now = new Date();
  let entry = progressDoc.lessonProgress.find(
    (item) => item.lessonId.toString() === lesson._id.toString()
  );

  if (!entry) {
    progressDoc.lessonProgress.push({
      lessonId: lesson._id,
      lastPositionSeconds: clampedPosition,
      durationSeconds: effectiveDuration,
      completed: false,
      completedAt: null,
      updatedAt: now,
    });
    entry = progressDoc.lessonProgress[progressDoc.lessonProgress.length - 1];
  } else {
    entry.lastPositionSeconds = clampedPosition;
    entry.durationSeconds = effectiveDuration;
    entry.updatedAt = now;
  }

  const reachedCompletionThreshold =
    effectiveDuration > 0 && clampedPosition >= effectiveDuration * 0.9;
  if (completed === true || (!entry.completed && reachedCompletionThreshold)) {
    entry.completed = true;
    entry.completedAt = entry.completedAt || now;
  }

  progressDoc.lastLessonId = lesson._id;
  progressDoc.lastWatchedAt = now;
  recalculateCourseCompletion(progressDoc, lessonIds);

  await progressDoc.save();
  return progressDoc.toJSON();
}

export async function setLessonCompletion({ userId, courseId, lessonId, completed }) {
  const { lesson, lessonIds } = await resolveCourseAndLesson(courseId, lessonId, userId);

  let progressDoc = await CourseProgress.findOne({ userId, courseId });
  if (!progressDoc) {
    progressDoc = new CourseProgress({ userId, courseId, lessonProgress: [] });
  }

  const now = new Date();
  const entry = progressDoc.lessonProgress.find(
    (item) => item.lessonId.toString() === lesson._id.toString()
  );

  if (!entry) {
    progressDoc.lessonProgress.push({
      lessonId: lesson._id,
      lastPositionSeconds: completed ? lesson.durationSeconds : 0,
      durationSeconds: lesson.durationSeconds,
      completed,
      completedAt: completed ? now : null,
      updatedAt: now,
    });
  } else {
    entry.completed = completed;
    entry.completedAt = completed ? entry.completedAt || now : null;
    entry.updatedAt = now;
  }

  progressDoc.lastLessonId = lesson._id;
  progressDoc.lastWatchedAt = now;
  recalculateCourseCompletion(progressDoc, lessonIds);

  await progressDoc.save();
  return progressDoc.toJSON();
}
