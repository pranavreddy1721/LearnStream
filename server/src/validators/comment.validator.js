import { z } from "zod";
import {
  COMMENT_LANGUAGE_CODES,
  COMMENT_SORT_OPTIONS,
  MODERATION_ACTIONS,
  REPORT_REASONS,
} from "../constants/comments.js";

const emptyToUndefined = (value) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const listCommentsQuerySchema = z.object({
  lessonId: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(COMMENT_SORT_OPTIONS).default("newest")),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(30).default(10)),
});

export const createCommentSchema = z.object({
  lessonId: z.preprocess(emptyToUndefined, z.string().trim().nullable().optional()),
  parentCommentId: z.preprocess(emptyToUndefined, z.string().trim().nullable().optional()),
  content: z
    .string({ error: "Comment content is required" })
    .trim()
    .min(1, "Comment cannot be empty")
    .max(2000, "Comment must not exceed 2000 characters"),
});

export const updateCommentSchema = z.object({
  content: z
    .string({ error: "Comment content is required" })
    .trim()
    .min(1, "Comment cannot be empty")
    .max(2000, "Comment must not exceed 2000 characters"),
});

export const reactCommentSchema = z.object({
  type: z.enum(["like", "dislike", "none"]),
});

export const translateCommentSchema = z.object({
  targetLanguage: z.enum(COMMENT_LANGUAGE_CODES, {
    error: "Unsupported target language",
  }),
});

export const updateLanguagePreferenceSchema = z.object({
  preferredLanguage: z.enum(COMMENT_LANGUAGE_CODES, {
    error: "Unsupported language preference",
  }),
});

export const reportCommentSchema = z.object({
  reason: z.enum(REPORT_REASONS, {
    error: "Invalid report reason",
  }),
  details: z
    .string()
    .trim()
    .max(500, "Report details must not exceed 500 characters")
    .optional()
    .default(""),
});

export const moderationQueueQuerySchema = z.object({
  reportStatus: z.preprocess(
    emptyToUndefined,
    z.enum(["pending", "reviewed", "dismissed", "all"]).default("pending")
  ),
  commentStatus: z.preprocess(
    emptyToUndefined,
    z.enum(["all", "active", "hidden", "deleted"]).default("all")
  ),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).default(20)),
});

export const moderateCommentSchema = z.object({
  action: z.enum(Object.values(MODERATION_ACTIONS)),
  reason: z
    .string()
    .trim()
    .max(500, "Moderation reason must not exceed 500 characters")
    .optional()
    .default(""),
});
