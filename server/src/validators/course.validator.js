import { z } from "zod";
import { COURSE_CATEGORIES, COURSE_LEVELS } from "../constants/courses.js";

const emptyToUndefined = (value) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const courseListQuerySchema = z.object({
  category: z.preprocess(emptyToUndefined, z.enum(COURSE_CATEGORIES).optional()),
  level: z.preprocess(emptyToUndefined, z.enum(COURSE_LEVELS).optional()),
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(100, "Search query must not exceed 100 characters").optional()
  ),
  page: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).default(12)
  ),
});

export const updateLessonProgressSchema = z.object({
  positionSeconds: z
    .number({ error: "positionSeconds is required" })
    .finite()
    .min(0, "positionSeconds must be 0 or greater"),
  durationSeconds: z.number().finite().min(0).optional(),
  completed: z.boolean().optional(),
});

export const toggleLessonCompletionSchema = z.object({
  completed: z.boolean({ error: "completed boolean is required" }),
});
