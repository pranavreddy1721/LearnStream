import fs from "node:fs";
import mongoose from "mongoose";
import { SUBTITLE_LANGUAGES } from "../../constants/courses.js";
import { Course } from "../../models/course.model.js";
import { Lesson } from "../../models/lesson.model.js";
import { createMediaStorageService } from "../../services/storage.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { ensureSubscriptionAccess } from "../subscriptions/subscription.service.js";

const mediaStorage = createMediaStorageService();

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

  if (userId) {
    await ensureSubscriptionAccess(userId, course.requiredPlan || "free");
  }

  return lesson;
}

export async function getLessonVideoAsset(lessonId, userId = null, quality = null) {
  const lesson = await getPublishedLesson(lessonId, userId);

  let selectedAssetKey = lesson.videoAssetKey;
  if (quality) {
    const normalizedQuality = String(quality).trim().toLowerCase();
    const matchedSource = (lesson.videoSources || []).find(
      (source) => source.quality === normalizedQuality
    );
    if (!matchedSource) {
      throw new ApiError(404, "Requested video quality source is not available");
    }
    selectedAssetKey = matchedSource.assetKey;
  }

  const filePath = mediaStorage.resolveLocalAsset("videos", selectedAssetKey);

  if (!fs.existsSync(filePath)) {
    throw new ApiError(404, "Video file not found");
  }

  const stat = fs.statSync(filePath);
  return {
    lesson,
    filePath,
    fileSize: stat.size,
  };
}

export async function prepareLessonVideoStream(
  lessonId,
  rangeHeader,
  userId = null,
  quality = null
) {
  const { filePath, fileSize } = await getLessonVideoAsset(lessonId, userId, quality);

  if (!rangeHeader) {
    return {
      statusCode: 200,
      headers: {
        "Content-Length": fileSize,
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=300",
      },
      stream: fs.createReadStream(filePath),
    };
  }

  const match = /^bytes=(\d+)-(\d*)$/.exec(String(rangeHeader).trim());
  if (!match) {
    throw new ApiError(416, "Invalid Range header");
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : fileSize - 1;
  const end = Math.min(requestedEnd, fileSize - 1);

  if (!Number.isInteger(start) || !Number.isInteger(end) || start >= fileSize || start > end) {
    throw new ApiError(416, "Requested range not satisfiable");
  }

  const chunkSize = end - start + 1;

  return {
    statusCode: 206,
    headers: {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": "video/mp4",
      "Cache-Control": "private, max-age=300",
    },
    stream: fs.createReadStream(filePath, { start, end }),
  };
}

export async function getLessonSubtitleContent(lessonId, lang, userId = null) {
  if (!SUBTITLE_LANGUAGES.includes(lang)) {
    throw new ApiError(400, "Unsupported subtitle language");
  }

  const lesson = await getPublishedLesson(lessonId, userId);
  const track = lesson.subtitles.find((item) => item.lang === lang);
  if (!track) {
    throw new ApiError(404, "Subtitle track not found");
  }

  const filePath = mediaStorage.resolveLocalAsset("subtitles", track.assetKey);
  if (!fs.existsSync(filePath)) {
    throw new ApiError(404, "Subtitle file not found");
  }

  return fs.promises.readFile(filePath, "utf8");
}
