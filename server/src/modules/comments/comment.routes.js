import { Router } from "express";
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  requireVerifiedEmail,
  verifyTrustedOrigin,
} from "../../middlewares/auth.middleware.js";
import { createCommentRateLimiters } from "../../middlewares/rateLimit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import {
  createCommentSchema,
  moderateCommentSchema,
  reactCommentSchema,
  reportCommentSchema,
  translateCommentSchema,
  updateCommentSchema,
  updateLanguagePreferenceSchema,
} from "../../validators/comment.validator.js";
import { createCommentController } from "./comment.controller.js";
import { createCommentService } from "./comment.service.js";

export function createCommentRouter(options = {}) {
  const router = Router();
  const { writeLimiter, reactionLimiter, translationLimiter } = createCommentRateLimiters(
    options.limiters
  );
  const service = createCommentService({
    translationProvider: options.translationProvider,
    spamConfig: options.spamConfig,
  });
  const controller = createCommentController(service);

  router.get("/languages", controller.getLanguages);
  router.get("/courses/:courseId", optionalAuth, controller.listComments);

  router.get("/mentions/search", requireAuth, requireVerifiedEmail, controller.searchMentions);
  router.patch(
    "/preferences/language",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(updateLanguagePreferenceSchema),
    controller.updateLanguagePreference
  );

  router.post(
    "/courses/:courseId",
    writeLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(createCommentSchema),
    controller.createComment
  );

  router.patch(
    "/:commentId",
    writeLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(updateCommentSchema),
    controller.updateComment
  );
  router.delete(
    "/:commentId",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    controller.deleteComment
  );

  router.post(
    "/:commentId/reaction",
    reactionLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(reactCommentSchema),
    controller.reactComment
  );

  router.post(
    "/:commentId/translate",
    translationLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(translateCommentSchema),
    controller.translateComment
  );

  router.post(
    "/:commentId/report",
    writeLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(reportCommentSchema),
    controller.reportComment
  );

  router.get(
    "/admin/moderation",
    requireAuth,
    requireVerifiedEmail,
    requireAdmin,
    controller.getModerationQueue
  );
  router.patch(
    "/admin/moderation/:commentId",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    requireAdmin,
    validate(moderateCommentSchema),
    controller.moderateComment
  );

  return router;
}
