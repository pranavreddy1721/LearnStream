import { z } from "zod";

export const MEETING_ID_PATTERN = /^ls-[a-z0-9]{4}-[a-z0-9]{4}$/;

export function normalizeMeetingId(rawValue) {
  return typeof rawValue === "string" ? rawValue.trim().toLowerCase() : "";
}

export const createMeetingSchema = z.object({
  title: z
    .string({ error: "Meeting title is required" })
    .trim()
    .min(3, "Meeting title must be at least 3 characters")
    .max(120, "Meeting title must not exceed 120 characters"),
  maxParticipants: z.coerce
    .number()
    .int("Max participants must be a whole number")
    .min(2, "Meeting must allow at least 2 participants")
    .max(8, "Peer-to-peer group calls support at most 8 participants")
    .default(6),
  isLocked: z.boolean().optional().default(false),
});

export const meetingPermissionsPatchSchema = z
  .object({
    allowAudio: z.boolean().optional(),
    allowVideo: z.boolean().optional(),
    allowScreenShare: z.boolean().optional(),
    allowChat: z.boolean().optional(),
  })
  .strict();

export const updateMeetingSettingsSchema = z
  .object({
    isLocked: z.boolean().optional(),
    permissions: meetingPermissionsPatchSchema.optional(),
  })
  .refine(
    (data) =>
      data.isLocked !== undefined ||
      (data.permissions && Object.keys(data.permissions).length > 0),
    {
      message: "Provide at least one setting to update",
    }
  );
