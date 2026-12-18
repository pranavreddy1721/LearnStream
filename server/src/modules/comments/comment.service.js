import mongoose from "mongoose";
import {
  COMMENT_LANGUAGE_CODES,
  COMMENT_STATUS,
  MODERATION_ACTIONS,
  REPORT_STATUS,
} from "../../constants/comments.js";
import { USER_ROLES } from "../../constants/roles.js";
import { Comment } from "../../models/comment.model.js";
import { CommentReaction } from "../../models/commentReaction.model.js";
import { CommentReport } from "../../models/commentReport.model.js";
import { Course } from "../../models/course.model.js";
import { Lesson } from "../../models/lesson.model.js";
import { ModerationLog } from "../../models/moderationLog.model.js";
import { User } from "../../models/user.model.js";
import { createTranslationService } from "../../services/translation.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { ensureSubscriptionAccess } from "../subscriptions/subscription.service.js";
import {
  MAX_COMMENT_LINKS,
  computeNormalizedContentHash,
  countExternalLinks,
  detectProfanity,
  extractResolvedMentions,
} from "./moderation.utils.js";

const commentCreateLocksByUser = new Map();

async function withUserCommentCreateLock(userId, task) {
  const key = userId.toString();
  const previous = commentCreateLocksByUser.get(key) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  commentCreateLocksByUser.set(key, next);
  try {
    return await next;
  } finally {
    if (commentCreateLocksByUser.get(key) === next) {
      commentCreateLocksByUser.delete(key);
    }
  }
}

function toIdString(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && value._id) return value._id.toString();
  return value.toString();
}

function getSortOrder(sort) {
  if (sort === "oldest") {
    return { createdAt: 1 };
  }
  if (sort === "most_liked") {
    return { likesCount: -1, createdAt: -1 };
  }
  return { createdAt: -1 };
}

function serializeAuthor(commentDoc) {
  const populated =
    commentDoc.authorId && typeof commentDoc.authorId === "object" && commentDoc.authorId.name
      ? commentDoc.authorId
      : null;

  if (!populated || populated.isActive === false) {
    return {
      id: toIdString(commentDoc.authorId) || null,
      name: commentDoc.status === COMMENT_STATUS.DELETED ? "Deleted User" : "Former Learner",
      avatarUrl: null,
      role: "learner",
    };
  }

  return {
    id: populated._id.toString(),
    name: populated.name,
    avatarUrl: populated.avatarUrl || null,
    role: populated.role || "learner",
  };
}

function serializePublicComment(commentDoc, reactionMap, replies = [], isDeletedPlaceholder = false) {
  const commentId = commentDoc._id.toString();

  if (isDeletedPlaceholder) {
    return {
      id: commentId,
      courseId: toIdString(commentDoc.courseId),
      lessonId: toIdString(commentDoc.lessonId) || null,
      parentCommentId: toIdString(commentDoc.parentCommentId) || null,
      rootCommentId: toIdString(commentDoc.rootCommentId) || null,
      author: { id: null, name: "Deleted User", avatarUrl: null, role: "learner" },
      location: null,
      content: "[This comment was deleted]",
      mentions: [],
      likesCount: 0,
      dislikesCount: 0,
      repliesCount: replies.length,
      myReaction: null,
      isEdited: false,
      editedAt: null,
      status: COMMENT_STATUS.DELETED,
      isDeletedPlaceholder: true,
      translations: [],
      createdAt: commentDoc.createdAt,
      updatedAt: commentDoc.updatedAt,
      replies,
    };
  }

  return {
    id: commentId,
    courseId: toIdString(commentDoc.courseId),
    lessonId: toIdString(commentDoc.lessonId) || null,
    parentCommentId: toIdString(commentDoc.parentCommentId) || null,
    rootCommentId: toIdString(commentDoc.rootCommentId) || null,
    author: serializeAuthor(commentDoc),
    location: commentDoc.authorLocation || null,
    content: commentDoc.content,
    mentions: (commentDoc.mentions || []).map((m) => ({
      userId: toIdString(m.userId),
      name: m.name,
    })),
    likesCount: commentDoc.likesCount || 0,
    dislikesCount: commentDoc.dislikesCount || 0,
    repliesCount: commentDoc.repliesCount || 0,
    myReaction: reactionMap.get(commentId) || null,
    isEdited: Boolean(commentDoc.isEdited),
    editedAt: commentDoc.editedAt || null,
    status: commentDoc.status,
    isDeletedPlaceholder: false,
    translations: (commentDoc.translations || []).map((t) => ({
      language: t.language,
      translatedText: t.translatedText,
      provider: t.provider,
      translatedAt: t.translatedAt,
    })),
    createdAt: commentDoc.createdAt,
    updatedAt: commentDoc.updatedAt,
    replies,
  };
}

export function createCommentService(options = {}) {
  const translationService = createTranslationService(options.translationProvider);
  const spamBurstWindowMs = options.spamConfig?.burstWindowMs ?? 60 * 1000;
  const spamBurstMaxCount = options.spamConfig?.burstMaxCount ?? 5;
  const duplicateWindowMs = options.spamConfig?.duplicateWindowMs ?? 10 * 60 * 1000;

  async function resolveCommentTarget(courseId, lessonId = null, userId = null, enforcePlan = false) {
    if (!mongoose.isValidObjectId(courseId)) {
      throw new ApiError(400, "Invalid course ID");
    }

    const course = await Course.findOne({ _id: courseId, isPublished: true }).select(
      "_id title slug requiredPlan"
    );
    if (!course) {
      throw new ApiError(404, "Course not found");
    }

    let lesson = null;
    if (lessonId) {
      if (!mongoose.isValidObjectId(lessonId)) {
        throw new ApiError(400, "Invalid lesson ID");
      }
      lesson = await Lesson.findOne({ _id: lessonId, courseId: course._id }).select("_id title");
      if (!lesson) {
        throw new ApiError(404, "Lesson not found for this course");
      }
    }

    if (enforcePlan && lesson && userId) {
      await ensureSubscriptionAccess(userId, course.requiredPlan || "free");
    }

    return { course, lesson };
  }

  function validateContentModeration(content) {
    if (detectProfanity(content)) {
      throw new ApiError(
        400,
        "Your comment contains prohibited language and cannot be posted."
      );
    }

    if (countExternalLinks(content) > MAX_COMMENT_LINKS) {
      throw new ApiError(
        400,
        `Comments may include at most ${MAX_COMMENT_LINKS} external links.`
      );
    }
  }

  async function enforceAntiSpamGuards(userId, courseId, contentHash) {
    const burstSince = new Date(Date.now() - spamBurstWindowMs);
    const recentCount = await Comment.countDocuments({
      authorId: userId,
      createdAt: { $gte: burstSince },
    });

    if (recentCount >= spamBurstMaxCount) {
      throw new ApiError(
        429,
        "You are posting comments too frequently. Please wait a minute before trying again."
      );
    }

    const duplicateSince = new Date(Date.now() - duplicateWindowMs);
    const duplicate = await Comment.findOne({
      authorId: userId,
      courseId,
      normalizedContentHash: contentHash,
      status: { $ne: COMMENT_STATUS.DELETED },
      createdAt: { $gte: duplicateSince },
    }).select("_id");

    if (duplicate) {
      throw new ApiError(
        400,
        "Duplicate comment detected. Please avoid posting the same message repeatedly."
      );
    }
  }

  async function listCommentsForTarget({ courseId, lessonId = null, sort = "newest", page = 1, limit = 10, viewerUserId = null }) {
    await resolveCommentTarget(courseId, lessonId);

    const scopeFilter = {
      courseId,
      lessonId: lessonId || null,
    };

    const [activeRootsWithScope, deletedRootIdsWithActiveReplies, totalCount] = await Promise.all([
      Comment.find({
        ...scopeFilter,
        parentCommentId: null,
        status: COMMENT_STATUS.ACTIVE,
      }).select("_id"),
      Comment.distinct("rootCommentId", {
        ...scopeFilter,
        rootCommentId: { $ne: null },
        status: COMMENT_STATUS.ACTIVE,
      }),
      Comment.countDocuments({
        ...scopeFilter,
        status: COMMENT_STATUS.ACTIVE,
      }),
    ]);

    const visibleRootIdSet = new Set([
      ...activeRootsWithScope.map((d) => d._id.toString()),
      ...deletedRootIdsWithActiveReplies.map((id) => id.toString()),
    ]);

    const visibleRootIds = Array.from(visibleRootIdSet);
    const totalRoots = visibleRootIds.length;
    const totalPages = Math.max(1, Math.ceil(totalRoots / limit));
    const skip = (page - 1) * limit;

    if (visibleRootIds.length === 0) {
      return {
        comments: [],
        totalCount,
        pagination: {
          page,
          limit,
          totalRoots,
          totalPages,
          hasMore: false,
        },
        translation: translationService.getProviderStatus(),
      };
    }

    const rootDocs = await Comment.find({
      _id: { $in: visibleRootIds },
      status: { $in: [COMMENT_STATUS.ACTIVE, COMMENT_STATUS.DELETED] },
    })
      .populate("authorId", "name avatarUrl role isActive")
      .sort(getSortOrder(sort))
      .skip(skip)
      .limit(limit);

    const fetchedRootIds = rootDocs.map((d) => d._id);
    const replyDocs = await Comment.find({
      rootCommentId: { $in: fetchedRootIds },
      status: COMMENT_STATUS.ACTIVE,
    })
      .populate("authorId", "name avatarUrl role isActive")
      .sort({ createdAt: 1 });

    const allVisibleIds = [
      ...rootDocs.filter((d) => d.status === COMMENT_STATUS.ACTIVE).map((d) => d._id),
      ...replyDocs.map((d) => d._id),
    ];

    const reactionMap = new Map();
    if (viewerUserId && allVisibleIds.length > 0) {
      const reactions = await CommentReaction.find({
        commentId: { $in: allVisibleIds },
        userId: viewerUserId,
      }).select("commentId type");

      for (const r of reactions) {
        reactionMap.set(r.commentId.toString(), r.type);
      }
    }

    const repliesByRoot = new Map();
    for (const reply of replyDocs) {
      const rootKey = reply.rootCommentId.toString();
      if (!repliesByRoot.has(rootKey)) {
        repliesByRoot.set(rootKey, []);
      }
      repliesByRoot.get(rootKey).push(serializePublicComment(reply, reactionMap, [], false));
    }

    const serializedRoots = [];
    for (const root of rootDocs) {
      const replies = repliesByRoot.get(root._id.toString()) || [];
      if (root.status === COMMENT_STATUS.DELETED && replies.length === 0) {
        continue;
      }
      serializedRoots.push(
        serializePublicComment(
          root,
          reactionMap,
          replies,
          root.status === COMMENT_STATUS.DELETED
        )
      );
    }

    return {
      comments: serializedRoots,
      totalCount,
      pagination: {
        page,
        limit,
        totalRoots,
        totalPages,
        hasMore: page < totalPages,
      },
      translation: translationService.getProviderStatus(),
    };
  }

  async function createComment({ courseId, lessonId = null, parentCommentId = null, content, user, authorLocation = null }) {
    const { course, lesson } = await resolveCommentTarget(courseId, lessonId, user._id, true);
    validateContentModeration(content);

    const normalizedContentHash = computeNormalizedContentHash(content);
    let parentComment = null;
    let rootCommentId = null;

    if (parentCommentId) {
      if (!mongoose.isValidObjectId(parentCommentId)) {
        throw new ApiError(400, "Invalid parent comment ID");
      }

      parentComment = await Comment.findOne({
        _id: parentCommentId,
        courseId: course._id,
        lessonId: lesson ? lesson._id : null,
      });

      if (!parentComment || parentComment.status !== COMMENT_STATUS.ACTIVE) {
        throw new ApiError(404, "Parent comment is unavailable for replies");
      }

      rootCommentId = parentComment.rootCommentId || parentComment._id;
    }

    const mentions = await extractResolvedMentions(content);

    const created = await withUserCommentCreateLock(user._id, async () => {
      await enforceAntiSpamGuards(user._id, course._id, normalizedContentHash);

      return Comment.create({
        courseId: course._id,
        lessonId: lesson ? lesson._id : null,
        parentCommentId: parentComment ? parentComment._id : null,
        rootCommentId,
        authorId: user._id,
        authorSnapshot: {
          name: user.name,
          avatarUrl: user.avatarUrl || null,
          role: user.role || USER_ROLES.LEARNER,
        },
        authorLocation: authorLocation || null,
        content,
        normalizedContentHash,
        mentions,
      });
    });

    if (rootCommentId) {
      await Comment.updateOne({ _id: rootCommentId }, { $inc: { repliesCount: 1 } });
    }

    await created.populate("authorId", "name avatarUrl role isActive");
    return serializePublicComment(created, new Map(), [], false);
  }

  async function updateComment({ commentId, content, user }) {
    if (!mongoose.isValidObjectId(commentId)) {
      throw new ApiError(400, "Invalid comment ID");
    }

    const comment = await Comment.findById(commentId).populate(
      "authorId",
      "name avatarUrl role isActive"
    );
    if (!comment || comment.status === COMMENT_STATUS.DELETED) {
      throw new ApiError(404, "Comment not found");
    }

    if (toIdString(comment.authorId) !== user._id.toString()) {
      throw new ApiError(403, "You can only edit your own comments");
    }

    if (comment.status === COMMENT_STATUS.HIDDEN) {
      throw new ApiError(403, "Hidden comments cannot be edited");
    }

    validateContentModeration(content);

    comment.content = content;
    comment.normalizedContentHash = computeNormalizedContentHash(content);
    comment.mentions = await extractResolvedMentions(content);
    comment.isEdited = true;
    comment.editedAt = new Date();
    comment.translations = [];
    await comment.save();

    return serializePublicComment(comment, new Map(), [], false);
  }

  async function deleteComment({ commentId, user }) {
    if (!mongoose.isValidObjectId(commentId)) {
      throw new ApiError(400, "Invalid comment ID");
    }

    const comment = await Comment.findById(commentId);
    if (!comment || comment.status === COMMENT_STATUS.DELETED) {
      throw new ApiError(404, "Comment not found");
    }

    const isOwner = toIdString(comment.authorId) === user._id.toString();
    const isAdmin = user.role === USER_ROLES.ADMIN;

    if (!isOwner && !isAdmin) {
      throw new ApiError(403, "You do not have permission to delete this comment");
    }

    const previousStatus = comment.status;
    comment.status = COMMENT_STATUS.DELETED;

    if (isAdmin && !isOwner) {
      comment.moderationHistory.push({
        action: MODERATION_ACTIONS.DELETE,
        reason: "Removed by moderator",
        actorId: user._id,
        actorName: user.name,
        createdAt: new Date(),
      });

      await ModerationLog.create({
        commentId: comment._id,
        courseId: comment.courseId,
        lessonId: comment.lessonId,
        actorId: user._id,
        actorName: user.name,
        targetUserId: comment.authorId,
        action: MODERATION_ACTIONS.DELETE,
        reason: "Removed by moderator",
        previousStatus,
        nextStatus: COMMENT_STATUS.DELETED,
      });

      await CommentReport.updateMany(
        { commentId: comment._id, status: REPORT_STATUS.PENDING },
        {
          $set: {
            status: REPORT_STATUS.REVIEWED,
            resolvedBy: user._id,
            resolvedAt: new Date(),
            resolutionNote: "Comment deleted by admin",
          },
        }
      );
    }

    await comment.save();

    if (comment.rootCommentId) {
      const remainingReplies = await Comment.countDocuments({
        rootCommentId: comment.rootCommentId,
        status: COMMENT_STATUS.ACTIVE,
      });
      await Comment.updateOne(
        { _id: comment.rootCommentId },
        { $set: { repliesCount: remainingReplies } }
      );
    }

    return {
      commentId: comment._id.toString(),
      status: comment.status,
    };
  }

  async function toggleCommentReaction({ commentId, type, userId }) {
    if (!mongoose.isValidObjectId(commentId)) {
      throw new ApiError(400, "Invalid comment ID");
    }

    const comment = await Comment.findById(commentId);
    if (!comment || comment.status !== COMMENT_STATUS.ACTIVE) {
      throw new ApiError(404, "Comment not found");
    }

    const nextReaction = type === "none" ? null : type;

    if (type === "none") {
      await CommentReaction.deleteOne({ commentId: comment._id, userId });
    } else {
      try {
        await CommentReaction.findOneAndUpdate(
          { commentId: comment._id, userId },
          { $set: { type } },
          { upsert: true, returnDocument: "after" }
        );
      } catch (err) {
        if (err?.code === 11000) {
          await CommentReaction.updateOne(
            { commentId: comment._id, userId },
            { $set: { type } }
          );
        } else {
          throw err;
        }
      }
    }

    const [likesCount, dislikesCount] = await Promise.all([
      CommentReaction.countDocuments({ commentId: comment._id, type: "like" }),
      CommentReaction.countDocuments({ commentId: comment._id, type: "dislike" }),
    ]);

    comment.likesCount = likesCount;
    comment.dislikesCount = dislikesCount;
    await comment.save();

    return {
      commentId: comment._id.toString(),
      likesCount,
      dislikesCount,
      myReaction: nextReaction,
    };
  }

  async function translateComment({ commentId, targetLanguage }) {
    if (!COMMENT_LANGUAGE_CODES.includes(targetLanguage)) {
      throw new ApiError(400, "Unsupported target language");
    }

    if (!mongoose.isValidObjectId(commentId)) {
      throw new ApiError(400, "Invalid comment ID");
    }

    const comment = await Comment.findById(commentId);
    if (!comment || comment.status !== COMMENT_STATUS.ACTIVE) {
      throw new ApiError(404, "Comment not found");
    }

    const cached = (comment.translations || []).find(
      (entry) => entry.language === targetLanguage
    );
    if (cached) {
      return {
        commentId: comment._id.toString(),
        targetLanguage,
        translatedText: cached.translatedText,
        provider: cached.provider,
        cached: true,
        translatedAt: cached.translatedAt,
      };
    }

    const translated = await translationService.translateText({
      text: comment.content,
      targetLanguage,
    });

    const cacheEntry = {
      language: targetLanguage,
      translatedText: translated.translatedText,
      provider: translated.provider,
      translatedAt: new Date(),
    };

    comment.translations = (comment.translations || []).filter(
      (entry) => entry.language !== targetLanguage
    );
    comment.translations.push(cacheEntry);
    await comment.save();

    return {
      commentId: comment._id.toString(),
      targetLanguage,
      translatedText: cacheEntry.translatedText,
      provider: cacheEntry.provider,
      cached: false,
      translatedAt: cacheEntry.translatedAt,
    };
  }

  async function updateUserPreferredLanguage({ userId, preferredLanguage }) {
    if (!COMMENT_LANGUAGE_CODES.includes(preferredLanguage)) {
      throw new ApiError(400, "Unsupported language preference");
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: { preferredLanguage } },
      { returnDocument: "after" }
    );

    if (!updatedUser) {
      throw new ApiError(404, "User not found");
    }

    return updatedUser.toJSON();
  }

  async function reportComment({ commentId, reason, details, userId }) {
    if (!mongoose.isValidObjectId(commentId)) {
      throw new ApiError(400, "Invalid comment ID");
    }

    const comment = await Comment.findById(commentId);
    if (!comment || comment.status !== COMMENT_STATUS.ACTIVE) {
      throw new ApiError(404, "Comment is unavailable");
    }

    if (toIdString(comment.authorId) === userId.toString()) {
      throw new ApiError(400, "You cannot report your own comment");
    }

    try {
      const report = await CommentReport.create({
        commentId: comment._id,
        reporterId: userId,
        reason,
        details: details || "",
      });

      const totalReports = await CommentReport.countDocuments({ commentId: comment._id });
      comment.reportsCount = totalReports;
      await comment.save();

      return {
        reportId: report._id.toString(),
        commentId: comment._id.toString(),
        reason: report.reason,
        status: report.status,
        reportsCount: totalReports,
      };
    } catch (err) {
      if (err?.code === 11000) {
        throw new ApiError(409, "You have already reported this comment");
      }
      throw err;
    }
  }

  async function searchMentionableUsers(query) {
    const clean = String(query || "").trim();
    if (!clean) {
      return [];
    }

    const regex = new RegExp(clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const users = await User.find({
      isActive: true,
      isEmailVerified: true,
      name: regex,
    })
      .select("_id name avatarUrl role")
      .sort({ name: 1 })
      .limit(8);

    return users.map((u) => ({
      id: u._id.toString(),
      name: u.name,
      avatarUrl: u.avatarUrl || null,
      role: u.role,
    }));
  }

  async function listModerationQueue({
    reportStatus = "pending",
    commentStatus = "all",
    page = 1,
    limit = 20,
  }) {
    const reportFilter = reportStatus === "all" ? {} : { status: reportStatus };
    const matchedCommentIds = await CommentReport.distinct("commentId", reportFilter);

    const commentFilter = { _id: { $in: matchedCommentIds } };
    if (commentStatus !== "all") {
      commentFilter.status = commentStatus;
    }

    const total = await Comment.countDocuments(commentFilter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const skip = (page - 1) * limit;

    const [comments, recentLogs] = await Promise.all([
      Comment.find(commentFilter)
        .populate("authorId", "name email avatarUrl role isActive")
        .populate("courseId", "title slug")
        .populate("lessonId", "title order")
        .sort({ reportsCount: -1, updatedAt: -1 })
        .skip(skip)
        .limit(limit),
      ModerationLog.find({})
        .sort({ createdAt: -1 })
        .limit(25),
    ]);

    const commentIds = comments.map((c) => c._id);
    const reports = await CommentReport.find({
      commentId: { $in: commentIds },
      ...reportFilter,
    })
      .populate("reporterId", "name email")
      .sort({ createdAt: -1 });

    const reportsByComment = new Map();
    for (const r of reports) {
      const key = r.commentId.toString();
      if (!reportsByComment.has(key)) {
        reportsByComment.set(key, []);
      }
      reportsByComment.get(key).push({
        id: r._id.toString(),
        reason: r.reason,
        details: r.details,
        status: r.status,
        reporterName: r.reporterId?.name || "Deleted User",
        resolutionNote: r.resolutionNote,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
      });
    }

    const items = comments.map((c) => ({
      id: c._id.toString(),
      content: c.content,
      status: c.status,
      reportsCount: c.reportsCount || 0,
      courseTitle: c.courseId?.title || "Unknown Course",
      courseSlug: c.courseId?.slug || "",
      lessonTitle: c.lessonId ? `${c.lessonId.order}. ${c.lessonId.title}` : null,
      author: serializeAuthor(c),
      createdAt: c.createdAt,
      moderationHistory: c.moderationHistory || [],
      reports: reportsByComment.get(c._id.toString()) || [],
    }));

    return {
      items,
      recentLogs: recentLogs.map((log) => ({
        id: log._id.toString(),
        commentId: log.commentId.toString(),
        action: log.action,
        actorName: log.actorName,
        reason: log.reason,
        previousStatus: log.previousStatus,
        nextStatus: log.nextStatus,
        createdAt: log.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async function moderateComment({ commentId, action, reason = "", adminUser }) {
    if (!mongoose.isValidObjectId(commentId)) {
      throw new ApiError(400, "Invalid comment ID");
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new ApiError(404, "Comment not found");
    }

    const previousStatus = comment.status;
    let nextStatus = previousStatus;
    let nextReportStatus = REPORT_STATUS.REVIEWED;

    if (action === MODERATION_ACTIONS.HIDE) {
      nextStatus = COMMENT_STATUS.HIDDEN;
    } else if (action === MODERATION_ACTIONS.RESTORE) {
      nextStatus = COMMENT_STATUS.ACTIVE;
    } else if (action === MODERATION_ACTIONS.DELETE) {
      nextStatus = COMMENT_STATUS.DELETED;
    } else if (action === MODERATION_ACTIONS.DISMISS_REPORT) {
      nextReportStatus = REPORT_STATUS.DISMISSED;
    }

    comment.status = nextStatus;
    comment.moderationHistory.push({
      action,
      reason: reason || `Moderation action: ${action}`,
      actorId: adminUser._id,
      actorName: adminUser.name,
      createdAt: new Date(),
    });
    await comment.save();

    if (comment.rootCommentId) {
      const remainingReplies = await Comment.countDocuments({
        rootCommentId: comment.rootCommentId,
        status: COMMENT_STATUS.ACTIVE,
      });
      await Comment.updateOne(
        { _id: comment.rootCommentId },
        { $set: { repliesCount: remainingReplies } }
      );
    }

    await Promise.all([
      CommentReport.updateMany(
        { commentId: comment._id, status: REPORT_STATUS.PENDING },
        {
          $set: {
            status: nextReportStatus,
            resolvedBy: adminUser._id,
            resolvedAt: new Date(),
            resolutionNote: reason || action,
          },
        }
      ),
      ModerationLog.create({
        commentId: comment._id,
        courseId: comment.courseId,
        lessonId: comment.lessonId,
        actorId: adminUser._id,
        actorName: adminUser.name,
        targetUserId: comment.authorId,
        action,
        reason: reason || `Moderation action: ${action}`,
        previousStatus,
        nextStatus,
      }),
    ]);

    return {
      commentId: comment._id.toString(),
      previousStatus,
      status: nextStatus,
    };
  }

  return {
    getLanguageConfig() {
      return translationService.getProviderStatus();
    },
    listCommentsForTarget,
    createComment,
    updateComment,
    deleteComment,
    toggleCommentReaction,
    translateComment,
    updateUserPreferredLanguage,
    reportComment,
    searchMentionableUsers,
    listModerationQueue,
    moderateComment,
  };
}
