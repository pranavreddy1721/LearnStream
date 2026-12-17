import { Router } from "express";
import {
  requireAuth,
  requireVerifiedEmail,
  verifyTrustedOrigin,
} from "../../middlewares/auth.middleware.js";
import { createDownloadRateLimiter } from "../../middlewares/rateLimit.middleware.js";
import {
  cancelDownload,
  getDownloadHistory,
  getDownloadQuota,
  requestDownload,
  streamDownloadFile,
} from "./download.controller.js";

export function createDownloadRouter({ limiters } = {}) {
  const router = Router();
  const downloadLimiter = createDownloadRateLimiter(limiters);

  router.get("/quota", requireAuth, requireVerifiedEmail, getDownloadQuota);
  router.get("/history", requireAuth, requireVerifiedEmail, getDownloadHistory);

  router.post(
    "/lessons/:lessonId/request",
    downloadLimiter,
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    requestDownload
  );

  router.get("/:downloadId/file", downloadLimiter, requireAuth, requireVerifiedEmail, streamDownloadFile);

  router.post(
    "/:downloadId/cancel",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    cancelDownload
  );

  return router;
}
