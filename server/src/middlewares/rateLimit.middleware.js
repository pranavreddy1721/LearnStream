import { rateLimit } from "express-rate-limit";

function createLimiter({ windowMs, limit, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message,
      });
    },
  });
}

export function createAuthRateLimiters(overrides = {}) {
  const fifteenMinutesMs = 15 * 60 * 1000;

  return {
    registerLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 10,
      message: "Too many registration attempts. Please try again later.",
      ...overrides.register,
    }),
    loginLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 15,
      skipSuccessfulRequests: true,
      message: "Too many login attempts. Please try again later.",
      ...overrides.login,
    }),
    refreshLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 30,
      message: "Too many token refresh requests. Please try again later.",
      ...overrides.refresh,
    }),
    otpLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 15,
      message: "Too many verification requests. Please try again later.",
      ...overrides.otp,
    }),
    passwordResetLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 10,
      message: "Too many password recovery attempts. Please try again later.",
      ...overrides.passwordReset,
    }),
  };
}

export function createDownloadRateLimiter(override = {}) {
  return createLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    message: "Too many download requests. Please try again later.",
    ...override,
  });
}

export function createMeetingRateLimiter(override = {}) {
  return createLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    message: "Too many meeting requests. Please try again later.",
    ...override,
  });
}

export function createProgressRateLimiter(override = {}) {
  return createLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    message: "Too many progress updates. Please try again in a moment.",
    ...override,
  });
}

export function createCommentRateLimiters(overrides = {}) {
  const fifteenMinutesMs = 15 * 60 * 1000;

  return {
    writeLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 25,
      message: "Too many comment submissions. Please wait a few minutes before posting again.",
      ...overrides.write,
    }),
    reactionLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 80,
      message: "Too many reaction requests. Please slow down.",
      ...overrides.reaction,
    }),
    translationLimiter: createLimiter({
      windowMs: fifteenMinutesMs,
      limit: 40,
      message: "Too many translation requests. Please try again shortly.",
      ...overrides.translation,
    }),
  };
}
