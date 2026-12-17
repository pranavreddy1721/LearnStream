import { Router } from "express";
import {
  requireAuth,
  requireVerifiedEmail,
  verifyTrustedOrigin,
} from "../../middlewares/auth.middleware.js";
import { createAuthRateLimiters } from "../../middlewares/rateLimit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { createMailService } from "../../services/mail.service.js";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendLoginOtpSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateThemePreferenceSchema,
  verifyEmailSchema,
  verifyLoginOtpSchema,
} from "../../validators/auth.validator.js";
import { createAuthController } from "./auth.controller.js";

export function createAuthRouter({ limiters, mailSender } = {}) {
  const router = Router();
  const { registerLimiter, loginLimiter, refreshLimiter, otpLimiter, passwordResetLimiter } =
    createAuthRateLimiters(limiters);
  const mailService = createMailService(mailSender);
  const controller = createAuthController(mailService);

  router.post("/register", registerLimiter, validate(registerSchema), controller.register);
  router.post("/verify-email", otpLimiter, validate(verifyEmailSchema), controller.verifyEmail);
  router.post(
    "/resend-verification",
    otpLimiter,
    validate(resendVerificationSchema),
    controller.resendVerification
  );

  router.post("/login", loginLimiter, validate(loginSchema), controller.login);
  router.post(
    "/forgot-password",
    passwordResetLimiter,
    validate(forgotPasswordSchema),
    controller.forgotPassword
  );
  router.post(
    "/reset-password",
    passwordResetLimiter,
    validate(resetPasswordSchema),
    controller.resetPassword
  );
  router.post(
    "/login/verify-otp",
    otpLimiter,
    validate(verifyLoginOtpSchema),
    controller.verifyLoginOtpHandler
  );
  router.post(
    "/login/resend-otp",
    otpLimiter,
    validate(resendLoginOtpSchema),
    controller.resendLoginOtpHandler
  );

  router.post("/refresh", refreshLimiter, verifyTrustedOrigin, controller.refresh);
  router.post("/logout", verifyTrustedOrigin, requireAuth, controller.logout);
  router.get("/me", requireAuth, controller.getCurrentUser);
  router.patch(
    "/theme",
    verifyTrustedOrigin,
    requireAuth,
    validate(updateThemePreferenceSchema),
    controller.updateTheme
  );

  router.get("/devices", requireAuth, requireVerifiedEmail, controller.getTrustedDevices);
  router.delete(
    "/devices",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    controller.revokeAllDevices
  );
  router.delete(
    "/devices/:deviceId",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    controller.revokeDevice
  );
  router.get("/login-history", requireAuth, requireVerifiedEmail, controller.getLoginHistory);

  return router;
}
