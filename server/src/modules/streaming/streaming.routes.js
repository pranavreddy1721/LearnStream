import { Router } from "express";
import {
  requireAuth,
  requireStreamAuth,
  requireVerifiedEmail,
} from "../../middlewares/auth.middleware.js";
import { issueStreamToken, streamSubtitle, streamVideo } from "./streaming.controller.js";

export function createStreamingRouter() {
  const router = Router();

  router.post("/lessons/:lessonId/token", requireAuth, requireVerifiedEmail, issueStreamToken);
  router.get("/lessons/:lessonId", requireStreamAuth, requireVerifiedEmail, streamVideo);
  router.get(
    "/lessons/:lessonId/subtitles/:lang",
    requireStreamAuth,
    requireVerifiedEmail,
    streamSubtitle
  );

  return router;
}
