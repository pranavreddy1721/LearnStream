import { Router } from "express";
import { requireAuth, requireVerifiedEmail } from "../../middlewares/auth.middleware.js";
import { streamSubtitle, streamVideo } from "./streaming.controller.js";

export function createStreamingRouter() {
  const router = Router();

  router.get("/lessons/:lessonId", requireAuth, requireVerifiedEmail, streamVideo);
  router.get(
    "/lessons/:lessonId/subtitles/:lang",
    requireAuth,
    requireVerifiedEmail,
    streamSubtitle
  );

  return router;
}
