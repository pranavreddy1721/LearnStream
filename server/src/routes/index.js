import { Router } from "express";
import { getDatabaseStatus } from "../config/db.js";
import { env } from "../config/env.js";
import { createAuthRouter } from "../modules/auth/auth.routes.js";
import { createCommentRouter } from "../modules/comments/comment.routes.js";
import { createCourseRouter } from "../modules/courses/course.routes.js";
import { createDownloadRouter } from "../modules/downloads/download.routes.js";
import { createMeetingRouter } from "../modules/meetings/meeting.routes.js";
import { createStreamingRouter } from "../modules/streaming/streaming.routes.js";
import { createSubscriptionRouter } from "../modules/subscriptions/subscription.routes.js";
import { ApiResponse } from "../utils/ApiResponse.js";

export function createApiV1Router(options = {}) {
  const router = Router();

  router.use(
    "/auth",
    createAuthRouter({
      limiters: options.authLimiters,
      mailSender: options.mailSender,
    })
  );
  router.use("/courses", createCourseRouter());
  router.use(
    "/comments",
    createCommentRouter({
      limiters: options.commentLimiters,
      translationProvider: options.translationProvider,
      spamConfig: options.commentSpamConfig,
    })
  );
  router.use("/downloads", createDownloadRouter({ limiters: options.downloadLimiters }));
  router.use("/meetings", createMeetingRouter({ limiter: options.meetingLimiter }));
  router.use("/stream", createStreamingRouter());
  router.use("/subscriptions", createSubscriptionRouter({ paymentGateway: options.paymentGateway }));

  router.get("/health", (_req, res) => {
    const database = getDatabaseStatus();
    const isDatabaseConnected = database === "connected";
    const statusCode = isDatabaseConnected ? 200 : 503;

    const healthData = {
      status: isDatabaseConnected ? "ok" : "degraded",
      service: "learnstream-api",
      environment: env.nodeEnv,
      database,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    res
      .status(statusCode)
      .json(
        new ApiResponse(
          statusCode,
          healthData,
          isDatabaseConnected ? "Service is healthy" : "Service degraded: database disconnected"
        )
      );
  });

  return router;
}
