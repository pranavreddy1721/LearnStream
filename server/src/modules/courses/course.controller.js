import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { courseListQuerySchema } from "../../validators/course.validator.js";
import {
  getCourseDetails,
  getCourseProgressForUser,
  listCourses,
  setLessonCompletion,
  updateLessonProgress,
} from "./course.service.js";

export async function getCourses(req, res) {
  const parsed = courseListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => ({
      field: issue.path.join(".") || "query",
      message: issue.message,
    }));
    throw new ApiError(400, "Invalid query parameters", errors);
  }

  const userId = req.user?.isEmailVerified ? req.user._id : null;
  const result = await listCourses(parsed.data, userId);

  res.status(200).json(new ApiResponse(200, result, "Courses retrieved successfully"));
}

export async function getCourseBySlugOrId(req, res) {
  const userId = req.user?.isEmailVerified ? req.user._id : null;
  const result = await getCourseDetails(req.params.slugOrId, userId);

  res.status(200).json(new ApiResponse(200, result, "Course retrieved successfully"));
}

export async function getCourseProgress(req, res) {
  const progress = await getCourseProgressForUser(req.user._id, req.params.courseId);
  res
    .status(200)
    .json(new ApiResponse(200, { progress }, "Course progress retrieved successfully"));
}

export async function saveLessonProgress(req, res) {
  const progress = await updateLessonProgress({
    userId: req.user._id,
    courseId: req.params.courseId,
    lessonId: req.params.lessonId,
    ...req.body,
  });

  res.status(200).json(new ApiResponse(200, { progress }, "Lesson progress saved"));
}

export async function toggleLessonCompletion(req, res) {
  const progress = await setLessonCompletion({
    userId: req.user._id,
    courseId: req.params.courseId,
    lessonId: req.params.lessonId,
    completed: req.body.completed,
  });

  res.status(200).json(new ApiResponse(200, { progress }, "Lesson completion updated"));
}
