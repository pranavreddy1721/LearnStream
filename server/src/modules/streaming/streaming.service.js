import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { isVideoQualityAllowed } from "../../config/plans.js";
import { SUBTITLE_LANGUAGES } from "../../constants/courses.js";
import { Course } from "../../models/course.model.js";
import { Lesson } from "../../models/lesson.model.js";
import { createMediaStorageService } from "../../services/storage.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { signStreamToken } from "../../utils/token.js";
import { ensureSubscriptionAccess } from "../subscriptions/subscription.service.js";

const mediaStorage = createMediaStorageService();

function selectLessonAssetKey(lesson, quality, maxAllowedQuality = null) {
  if (!quality) {
    return lesson.videoAssetKey;
  }

  const normalizedQuality = String(quality).trim().toLowerCase();
  const matchedSource = (lesson.videoSources || []).find(
    (source) => source.quality === normalizedQuality
  );
  if (!matchedSource) {
    throw new ApiError(404, "Requested video quality source is not available");
  }

  if (maxAllowedQuality && !isVideoQualityAllowed(matchedSource.quality, maxAllowedQuality)) {
    throw new ApiError(
      403,
      `Streaming in ${matchedSource.quality.toUpperCase()} requires a higher subscription plan (current limit: ${String(
        maxAllowedQuality
      ).toUpperCase()})`
    );
  }

  return matchedSource.assetKey;
}

async function getPublishedLesson(lessonId, userId = null) {
  if (!mongoose.isValidObjectId(lessonId)) {
    throw new ApiError(400, "Invalid lesson ID");
  }

  const lesson = await Lesson.findById(lessonId);
  if (!lesson) {
    throw new ApiError(404, "Lesson not found");
  }

  const course = await Course.findOne({ _id: lesson.courseId, isPublished: true }).select(
    "_id requiredPlan"
  );
  if (!course) {
    throw new ApiError(404, "Lesson not found");
  }

  let effectiveSubscription = null;
  if (userId) {
    effectiveSubscription = await ensureSubscriptionAccess(userId, course.requiredPlan || "free");
  }

  return {
    lesson,
    effectiveSubscription,
  };
}

export async function createLessonStreamToken(
  lessonId,
  user,
  quality = null,
  { renew = false } = {}
) {
  const { lesson, effectiveSubscription } = await getPublishedLesson(lessonId, user._id);
  const maxQuality = effectiveSubscription?.plan?.limits?.maxQuality || "480p";

  // Verify requested quality existence & entitlement eagerly when specified
  selectLessonAssetKey(lesson, quality, maxQuality);

  const token = signStreamToken(user, lesson._id);
  const decoded = jwt.decode(token);

  return {
    token,
    tokenType: "stream",
    lessonId: lesson._id.toString(),
    expiresIn: env.streamTokenExpiresIn,
    expiresAt: decoded?.exp ? new Date(decoded.exp * 1000).toISOString() : null,
    maxQuality,
    renewed: Boolean(renew),
  };
}

export async function getLessonVideoAsset(lessonId, userId = null, quality = null) {
  const { lesson, effectiveSubscription } = await getPublishedLesson(lessonId, userId);
  const maxQuality = userId ? effectiveSubscription?.plan?.limits?.maxQuality || "480p" : null;
  const selectedAssetKey = selectLessonAssetKey(lesson, quality, maxQuality);

  const metadata = await mediaStorage.getObjectMetadata({
    category: "videos",
    assetKey: selectedAssetKey,
  });

  return {
    lesson,
    assetKey: selectedAssetKey,
    filePath: metadata.filePath || null,
    fileSize: metadata.fileSize,
  };
}

export async function prepareLessonVideoStream(
  lessonId,
  rangeHeader,
  userId = null,
  quality = null
) {
  const { lesson, effectiveSubscription } = await getPublishedLesson(lessonId, userId);
  const maxQuality = userId ? effectiveSubscription?.plan?.limits?.maxQuality || "480p" : null;
  const selectedAssetKey = selectLessonAssetKey(lesson, quality, maxQuality);

  return mediaStorage.getObjectStream({
    category: "videos",
    assetKey: selectedAssetKey,
    rangeHeader,
  });
}

export async function getLessonSubtitleContent(lessonId, lang, userId = null) {
  if (!SUBTITLE_LANGUAGES.includes(lang)) {
    throw new ApiError(400, "Unsupported subtitle language");
  }

  const { lesson } = await getPublishedLesson(lessonId, userId);
  const track = lesson.subtitles.find((item) => item.lang === lang);
  if (!track) {
    throw new ApiError(404, "Subtitle track not found");
  }

  return mediaStorage.readTextObject({
    category: "subtitles",
    assetKey: track.assetKey,
  });
}
