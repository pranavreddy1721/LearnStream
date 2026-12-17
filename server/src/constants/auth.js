export const AUTH_SECURITY = Object.freeze({
  MAX_FAILED_LOGIN_ATTEMPTS: 5,
  LOGIN_LOCK_DURATION_MS: 15 * 60 * 1000,
  OTP_EXPIRES_IN_MS: 10 * 60 * 1000,
  OTP_MAX_ATTEMPTS: 5,
  OTP_RESEND_COOLDOWN_MS: 60 * 1000,
  PASSWORD_RESET_EXPIRES_IN_MS: 15 * 60 * 1000,
  PASSWORD_RESET_COOLDOWN_MS: 60 * 1000,
  LOGIN_CHALLENGE_EXPIRES_IN: "10m",
});

export const OTP_PURPOSES = Object.freeze({
  EMAIL_VERIFICATION: "email_verification",
  LOGIN_OTP: "login_otp",
});

export const LOGIN_STATUS = Object.freeze({
  SUCCESS: "success",
  FAILED: "failed",
  OTP_REQUIRED: "otp_required",
  LOCKED: "locked",
});
