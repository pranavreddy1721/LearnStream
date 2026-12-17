import { z } from "zod";
import { THEME_PREFERENCES } from "../constants/theme.js";

const emailField = z
  .string({ error: "Email is required" })
  .trim()
  .email("Please enter a valid email address")
  .toLowerCase();

const otpField = z
  .string({ error: "Verification code is required" })
  .trim()
  .regex(/^\d{6}$/, "Verification code must be a 6-digit number");

const optionalDeviceNameField = z
  .string()
  .trim()
  .min(1, "Device name cannot be empty")
  .max(100, "Device name must not exceed 100 characters")
  .optional();

const strongPasswordField = z
  .string({ error: "Password is required" })
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must not exceed 72 characters")
  .regex(/[a-z]/, "Password must include at least one lowercase letter")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter")
  .regex(/\d/, "Password must include at least one number");

export const registerSchema = z.object({
  name: z
    .string({ error: "Name is required" })
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must not exceed 80 characters"),
  email: emailField,
  password: strongPasswordField,
});

export const verifyEmailSchema = z.object({
  email: emailField,
  otp: otpField,
});

export const resendVerificationSchema = z.object({
  email: emailField,
});

export const loginSchema = z.object({
  email: emailField,
  password: z
    .string({ error: "Password is required" })
    .min(1, "Password is required")
    .max(72, "Password must not exceed 72 characters"),
  deviceName: optionalDeviceNameField,
});

export const verifyLoginOtpSchema = z.object({
  challengeToken: z
    .string({ error: "Challenge token is required" })
    .trim()
    .min(1, "Challenge token is required"),
  otp: otpField,
  trustDevice: z.boolean().optional().default(true),
  deviceName: optionalDeviceNameField,
});

export const resendLoginOtpSchema = z.object({
  challengeToken: z
    .string({ error: "Challenge token is required" })
    .trim()
    .min(1, "Challenge token is required"),
});

export const updateThemePreferenceSchema = z.object({
  themePreference: z.enum(THEME_PREFERENCES, {
    error: "Theme preference must be auto, light, or dark",
  }),
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const resetPasswordSchema = z.object({
  token: z
    .string({ error: "Reset token is required" })
    .trim()
    .min(32, "Invalid or expired password reset link")
    .max(128, "Invalid or expired password reset link"),
  password: strongPasswordField,
});
