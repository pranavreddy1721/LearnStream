import mongoose from "mongoose";
import { DOWNLOAD_STATUS } from "../../config/plans.js";
import { DownloadQuota } from "../../models/downloadQuota.model.js";
import { DownloadRecord } from "../../models/downloadRecord.model.js";
import { MonthlyDownloadQuota } from "../../models/monthlyDownloadQuota.model.js";
import { createMediaStorageService } from "../../services/storage.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { signDownloadToken, verifyDownloadToken } from "../../utils/token.js";
import { getLessonVideoAsset } from "../streaming/streaming.service.js";
import { resolveEffectiveSubscription } from "../subscriptions/subscription.service.js";

const mediaStorage = createMediaStorageService();

export function getUtcDayInfo(referenceDate = new Date()) {
  const dayKey = referenceDate.toISOString().slice(0, 10);
  const nextUtcMidnight = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate() + 1,
      0,
      0,
      0
    )
  );

  return {
    dayKey,
    timezone: "UTC",
    resetsAt: nextUtcMidnight.toISOString(),
  };
}

export function getUtcMonthInfo(referenceDate = new Date()) {
  const monthKey = referenceDate.toISOString().slice(0, 7);
  const nextUtcMonth = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() + 1, 1, 0, 0, 0)
  );

  return {
    monthKey,
    monthResetsAt: nextUtcMonth.toISOString(),
  };
}

function buildSafeFileName(lesson) {
  const slugPart = (lesson.slug || "lesson").replace(/[^a-z0-9-_]/gi, "-");
  return `learnstream-${slugPart}.mp4`;
}

export async function getUserDownloadQuota(userId, now = new Date()) {
  const effectiveSub = await resolveEffectiveSubscription(userId);
  const { dayKey, timezone, resetsAt } = getUtcDayInfo(now);
  const { monthKey, monthResetsAt } = getUtcMonthInfo(now);
  const dailyLimit = effectiveSub.plan?.limits?.dailyDownloads ?? 1;
  const monthlyLimit = effectiveSub.plan?.limits?.monthlyDownloads ?? dailyLimit * 30;

  const [quotaDoc, monthlyQuotaDoc] = await Promise.all([
    DownloadQuota.findOne({ userId, dayKey }),
    MonthlyDownloadQuota.findOne({ userId, monthKey }),
  ]);

  const usedToday = quotaDoc?.count || 0;
  const remainingToday = Math.max(0, dailyLimit - usedToday);
  const usedThisMonth = monthlyQuotaDoc?.count || 0;
  const remainingThisMonth = Math.max(0, monthlyLimit - usedThisMonth);

  return {
    planCode: effectiveSub.planCode,
    planName: effectiveSub.plan?.name || effectiveSub.planCode,
    dailyLimit,
    usedToday,
    remainingToday,
    monthlyLimit,
    usedThisMonth,
    remainingThisMonth,
    dayKey,
    monthKey,
    timezone,
    resetsAt,
    monthResetsAt,
  };
}

export async function requestLessonDownload({ user, lessonId, now = new Date() }) {
  const { lesson, fileSize } = await getLessonVideoAsset(lessonId, user._id);
  const effectiveSub = await resolveEffectiveSubscription(user._id);
  const dailyLimit = effectiveSub.plan?.limits?.dailyDownloads ?? 1;
  const monthlyLimit = effectiveSub.plan?.limits?.monthlyDownloads ?? dailyLimit * 30;
  const { dayKey, timezone, resetsAt } = getUtcDayInfo(now);
  const { monthKey, monthResetsAt } = getUtcMonthInfo(now);
  const fileName = buildSafeFileName(lesson);

  const existingRecord = await DownloadRecord.findOne({
    userId: user._id,
    lessonId: lesson._id,
    dayKey,
  });

  let record;
  let isRetry = false;

  if (existingRecord) {
    if (existingRecord.status === DOWNLOAD_STATUS.COMPLETED) {
      throw new ApiError(409, "You have already downloaded this video today");
    }

    if (
      existingRecord.status === DOWNLOAD_STATUS.PENDING ||
      existingRecord.status === DOWNLOAD_STATUS.IN_PROGRESS
    ) {
      throw new ApiError(409, "A download for this video is already in progress");
    }

    // Retry interrupted or failed download without consuming an additional daily quota slot
    const retried = await DownloadRecord.findOneAndUpdate(
      {
        _id: existingRecord._id,
        status: { $in: [DOWNLOAD_STATUS.INTERRUPTED, DOWNLOAD_STATUS.FAILED] },
      },
      {
        $set: {
          status: DOWNLOAD_STATUS.PENDING,
          planCode: effectiveSub.planCode,
          fileName,
          fileSizeBytes: fileSize,
          failureReason: null,
        },
        $inc: { retryCount: 1 },
      },
      { returnDocument: "after" }
    );

    if (!retried) {
      throw new ApiError(409, "A download for this video is already in progress");
    }

    record = retried;
    isRetry = true;
  } else {
    await Promise.all([
      DownloadQuota.findOneAndUpdate(
        { userId: user._id, dayKey },
        { $setOnInsert: { userId: user._id, dayKey, count: 0 } },
        { upsert: true }
      ),
      MonthlyDownloadQuota.findOneAndUpdate(
        { userId: user._id, monthKey },
        { $setOnInsert: { userId: user._id, monthKey, count: 0 } },
        { upsert: true }
      ),
    ]);

    const claimedDailyQuota = await DownloadQuota.findOneAndUpdate(
      { userId: user._id, dayKey, count: { $lt: dailyLimit } },
      { $inc: { count: 1 } },
      { returnDocument: "after" }
    );

    if (!claimedDailyQuota) {
      throw new ApiError(
        429,
        `Daily download limit (${dailyLimit}) reached for your ${effectiveSub.plan.name} plan. Resets at 00:00 UTC.`
      );
    }

    const claimedMonthlyQuota = await MonthlyDownloadQuota.findOneAndUpdate(
      { userId: user._id, monthKey, count: { $lt: monthlyLimit } },
      { $inc: { count: 1 } },
      { returnDocument: "after" }
    );

    if (!claimedMonthlyQuota) {
      await DownloadQuota.updateOne({ userId: user._id, dayKey }, { $inc: { count: -1 } });
      throw new ApiError(
        429,
        `Monthly download limit (${monthlyLimit}) reached for your ${effectiveSub.plan.name} plan. Resets on the 1st at 00:00 UTC.`
      );
    }

    try {
      record = await DownloadRecord.create({
        userId: user._id,
        courseId: lesson.courseId,
        lessonId: lesson._id,
        planCode: effectiveSub.planCode,
        dayKey,
        status: DOWNLOAD_STATUS.PENDING,
        fileName,
        fileSizeBytes: fileSize,
      });
    } catch (error) {
      await Promise.all([
        DownloadQuota.updateOne({ userId: user._id, dayKey }, { $inc: { count: -1 } }),
        MonthlyDownloadQuota.updateOne({ userId: user._id, monthKey }, { $inc: { count: -1 } }),
      ]);
      if (error?.code === 11000) {
        throw new ApiError(409, "Download already in progress or already completed today");
      }
      throw error;
    }
  }

  const downloadToken = signDownloadToken(user, record._id, lesson._id);
  const quota = await getUserDownloadQuota(user._id, now);

  return {
    downloadId: record._id.toString(),
    downloadToken,
    streamUrl: `/downloads/${record._id}/file?token=${encodeURIComponent(downloadToken)}`,
    fileName,
    fileSizeBytes: fileSize,
    isRetry,
    quota: {
      ...quota,
      timezone,
      resetsAt,
      monthResetsAt,
    },
  };
}

export async function prepareAuthorizedDownloadFile({ user, downloadId, downloadToken }) {
  if (!mongoose.isValidObjectId(downloadId)) {
    throw new ApiError(400, "Invalid download ID");
  }

  if (!downloadToken) {
    throw new ApiError(401, "Download token is required");
  }

  let decoded;
  try {
    decoded = verifyDownloadToken(downloadToken);
  } catch {
    throw new ApiError(401, "Invalid or expired download token");
  }

  if (
    decoded.sub !== user._id.toString() ||
    decoded.downloadId !== downloadId ||
    decoded.tokenVersion !== user.tokenVersion
  ) {
    throw new ApiError(401, "Invalid or revoked download token");
  }

  let asset;
  try {
    asset = await getLessonVideoAsset(decoded.lessonId, user._id);
  } catch (error) {
    await DownloadRecord.findOneAndUpdate(
      { _id: downloadId, userId: user._id, status: DOWNLOAD_STATUS.PENDING },
      { $set: { status: DOWNLOAD_STATUS.FAILED, failureReason: error.message } }
    );
    throw error;
  }

  const claimed = await DownloadRecord.findOneAndUpdate(
    {
      _id: downloadId,
      userId: user._id,
      status: DOWNLOAD_STATUS.PENDING,
    },
    {
      $set: {
        status: DOWNLOAD_STATUS.IN_PROGRESS,
        startedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );

  if (!claimed) {
    const existing = await DownloadRecord.findOne({ _id: downloadId, userId: user._id });
    if (!existing) {
      throw new ApiError(404, "Download record not found");
    }
    if (existing.status === DOWNLOAD_STATUS.COMPLETED) {
      throw new ApiError(409, "This download has already completed");
    }
    throw new ApiError(409, "This download is not ready for streaming");
  }

  const { stream } = await mediaStorage.getObjectStream({
    category: "videos",
    assetKey: asset.assetKey,
  });

  async function markCompleted() {
    await DownloadRecord.updateOne(
      { _id: claimed._id, status: DOWNLOAD_STATUS.IN_PROGRESS },
      {
        $set: {
          status: DOWNLOAD_STATUS.COMPLETED,
          bytesTransferred: asset.fileSize,
          completedAt: new Date(),
          failureReason: null,
        },
      }
    );
  }

  async function markInterrupted(reason = "Connection closed before download completed") {
    await DownloadRecord.updateOne(
      { _id: claimed._id, status: DOWNLOAD_STATUS.IN_PROGRESS },
      {
        $set: {
          status: DOWNLOAD_STATUS.INTERRUPTED,
          failureReason: reason,
        },
      }
    );
  }

  async function markFailed(reason = "Failed to stream download file") {
    await DownloadRecord.updateOne(
      { _id: claimed._id, status: DOWNLOAD_STATUS.IN_PROGRESS },
      {
        $set: {
          status: DOWNLOAD_STATUS.FAILED,
          failureReason: reason,
        },
      }
    );
  }

  return {
    record: claimed,
    fileName: claimed.fileName,
    fileSize: asset.fileSize,
    stream,
    markCompleted,
    markInterrupted,
    markFailed,
  };
}

export async function cancelPendingOrActiveDownload({ userId, downloadId, reason }) {
  if (!mongoose.isValidObjectId(downloadId)) {
    throw new ApiError(400, "Invalid download ID");
  }

  const updated = await DownloadRecord.findOneAndUpdate(
    {
      _id: downloadId,
      userId,
      status: { $in: [DOWNLOAD_STATUS.PENDING, DOWNLOAD_STATUS.IN_PROGRESS] },
    },
    {
      $set: {
        status: DOWNLOAD_STATUS.INTERRUPTED,
        failureReason: reason || "Cancelled by user",
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    const existing = await DownloadRecord.findOne({ _id: downloadId, userId });
    if (!existing) {
      throw new ApiError(404, "Download record not found");
    }
    return existing.toJSON();
  }

  return updated.toJSON();
}

export async function getUserDownloadHistory(userId, limitParam = 25) {
  const parsed = Number(limitParam);
  const limit = Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 50) : 25;

  const [records, quota] = await Promise.all([
    DownloadRecord.find({ userId })
      .populate("courseId", "title slug category requiredPlan")
      .populate("lessonId", "title slug order durationSeconds")
      .sort({ createdAt: -1 })
      .limit(limit),
    getUserDownloadQuota(userId),
  ]);

  const formatted = records.map((record) => {
    const json = record.toJSON();
    return {
      ...json,
      course: json.courseId && typeof json.courseId === "object" ? json.courseId : null,
      lesson: json.lessonId && typeof json.lessonId === "object" ? json.lessonId : null,
      courseId: json.courseId?._id || json.courseId,
      lessonId: json.lessonId?._id || json.lessonId,
    };
  });

  return {
    records: formatted,
    quota,
  };
}
