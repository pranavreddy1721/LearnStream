import {
  REPORT_REASONS,
  SUPPORTED_COMMENT_LANGUAGES,
} from "../../constants/comments.js";
import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import {
  listCommentsQuerySchema,
  moderationQueueQuerySchema,
} from "../../validators/comment.validator.js";
import { extractCommentLocation } from "./moderation.utils.js";

function parseQuery(schema, query) {
  const parsed = schema.safeParse(query);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => ({
      field: issue.path.join(".") || "query",
      message: issue.message,
    }));
    throw new ApiError(400, "Invalid query parameters", errors);
  }
  return parsed.data;
}

export function createCommentController(commentService) {
  return {
    getLanguages(_req, res) {
      const providerStatus = commentService.getLanguageConfig();
      res.status(200).json(
        new ApiResponse(
          200,
          {
            languages: SUPPORTED_COMMENT_LANGUAGES,
            reportReasons: REPORT_REASONS,
            ...providerStatus,
          },
          "Supported languages retrieved successfully"
        )
      );
    },

    async listComments(req, res) {
      const query = parseQuery(listCommentsQuerySchema, req.query);
      const viewerUserId = req.user?.isEmailVerified ? req.user._id : null;
      const result = await commentService.listCommentsForTarget({
        courseId: req.params.courseId,
        lessonId: query.lessonId || null,
        sort: query.sort,
        page: query.page,
        limit: query.limit,
        viewerUserId,
      });

      res.status(200).json(new ApiResponse(200, result, "Comments retrieved successfully"));
    },

    async createComment(req, res) {
      const authorLocation = extractCommentLocation(req);
      const comment = await commentService.createComment({
        courseId: req.params.courseId,
        lessonId: req.body.lessonId || null,
        parentCommentId: req.body.parentCommentId || null,
        content: req.body.content,
        user: req.user,
        authorLocation,
      });

      res.status(201).json(new ApiResponse(201, { comment }, "Comment posted successfully"));
    },

    async updateComment(req, res) {
      const comment = await commentService.updateComment({
        commentId: req.params.commentId,
        content: req.body.content,
        user: req.user,
      });

      res.status(200).json(new ApiResponse(200, { comment }, "Comment updated successfully"));
    },

    async deleteComment(req, res) {
      const result = await commentService.deleteComment({
        commentId: req.params.commentId,
        user: req.user,
      });

      res.status(200).json(new ApiResponse(200, result, "Comment deleted successfully"));
    },

    async reactComment(req, res) {
      const result = await commentService.toggleCommentReaction({
        commentId: req.params.commentId,
        type: req.body.type,
        userId: req.user._id,
      });

      res.status(200).json(new ApiResponse(200, result, "Reaction updated"));
    },

    async translateComment(req, res) {
      const translation = await commentService.translateComment({
        commentId: req.params.commentId,
        targetLanguage: req.body.targetLanguage,
      });

      res.status(200).json(
        new ApiResponse(200, { translation }, "Comment translated successfully")
      );
    },

    async updateLanguagePreference(req, res) {
      const user = await commentService.updateUserPreferredLanguage({
        userId: req.user._id,
        preferredLanguage: req.body.preferredLanguage,
      });

      res.status(200).json(
        new ApiResponse(200, { user }, "Preferred language updated")
      );
    },

    async reportComment(req, res) {
      const report = await commentService.reportComment({
        commentId: req.params.commentId,
        reason: req.body.reason,
        details: req.body.details,
        userId: req.user._id,
      });

      res.status(201).json(
        new ApiResponse(201, { report }, "Comment reported for moderator review")
      );
    },

    async searchMentions(req, res) {
      const users = await commentService.searchMentionableUsers(req.query.q);
      res.status(200).json(new ApiResponse(200, { users }, "Mention suggestions retrieved"));
    },

    async getModerationQueue(req, res) {
      const query = parseQuery(moderationQueueQuerySchema, req.query);
      const result = await commentService.listModerationQueue(query);

      res.status(200).json(
        new ApiResponse(200, result, "Moderation queue retrieved successfully")
      );
    },

    async moderateComment(req, res) {
      const result = await commentService.moderateComment({
        commentId: req.params.commentId,
        action: req.body.action,
        reason: req.body.reason,
        adminUser: req.user,
      });

      res.status(200).json(
        new ApiResponse(200, result, "Moderation action applied successfully")
      );
    },
  };
}
