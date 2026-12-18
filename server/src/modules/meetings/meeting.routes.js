import { Router } from "express";
import {
  requireAuth,
  requireVerifiedEmail,
  verifyTrustedOrigin,
} from "../../middlewares/auth.middleware.js";
import { createMeetingRateLimiter } from "../../middlewares/rateLimit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import {
  createMeetingSchema,
  updateMeetingSettingsSchema,
} from "../../validators/meeting.validator.js";
import * as meetingController from "./meeting.controller.js";

export function createMeetingRouter(options = {}) {
  const router = Router();
  const meetingLimiter = createMeetingRateLimiter(options.limiter);

  router.use(requireAuth, requireVerifiedEmail);

  router.get("/", meetingController.listMyMeetings);
  router.post(
    "/",
    meetingLimiter,
    verifyTrustedOrigin,
    validate(createMeetingSchema),
    meetingController.createMeeting
  );
  router.get("/:meetingId", meetingController.getMeetingDetails);
  router.get("/:meetingId/ice-servers", meetingController.getMeetingIceServers);
  router.patch(
    "/:meetingId/settings",
    meetingLimiter,
    verifyTrustedOrigin,
    validate(updateMeetingSettingsSchema),
    meetingController.updateMeetingSettings
  );
  router.post(
    "/:meetingId/end",
    meetingLimiter,
    verifyTrustedOrigin,
    meetingController.endMeeting
  );

  return router;
}
