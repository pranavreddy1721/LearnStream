import { Router } from "express";
import {
  optionalAuth,
  requireAuth,
  requireVerifiedEmail,
  verifyTrustedOrigin,
} from "../../middlewares/auth.middleware.js";
import { createProgressRateLimiter } from "../../middlewares/rateLimit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import {
  toggleLessonCompletionSchema,
  updateLessonProgressSchema,
} from "../../validators/course.validator.js";
import {
  getCourseBySlugOrId,
  getCourseProgress,
  getCourses,
  saveLessonProgress,
  toggleLessonCompletion,
} from "./course.controller.js";

export function createCourseRouter() {
  const router = Router();
  const progressLimiter = createProgressRateLimiter();

  router.get("/", optionalAuth, getCourses);
  router.get("/:slugOrId", optionalAuth, getCourseBySlugOrId);

  router.get("/:courseId/progress", requireAuth, requireVerifiedEmail, getCourseProgress);
  router.put(
    "/:courseId/lessons/:lessonId/progress",
    progressLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(updateLessonProgressSchema),
    saveLessonProgress
  );
  router.patch(
    "/:courseId/lessons/:lessonId/completion",
    progressLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(toggleLessonCompletionSchema),
    toggleLessonCompletion
  );

  return router;
}
