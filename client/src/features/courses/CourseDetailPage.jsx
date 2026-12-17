import axios from "axios";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  Subtitles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/features/auth/useAuth";
import { CommentSection } from "@/features/comments/CommentSection";
import { extractApiError } from "@/services/api";
import { formatDuration } from "@/utils/formatters";
import { fetchCourseDetails } from "./courses.api";

function getInitials(name) {
  return String(name || "I")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export function CourseDetailPage() {
  const { slug } = useParams();
  const { isAuthenticated, user } = useAuth();

  const [course, setCourse] = useState(null);
  const [lessons, setLessons] = useState([]);
  const [progress, setProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    fetchCourseDetails(slug, controller.signal)
      .then((payload) => {
        setCourse(payload.data?.course || null);
        setLessons(payload.data?.lessons || []);
        setProgress(payload.data?.progress || null);
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return;
        }
        setError(extractApiError(err, "Unable to load course details").message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading course details..." />
      </div>
    );
  }

  if (error || !course) {
    return (
      <section className="space-y-4">
        <Alert variant="error">{error || "Course not found"}</Alert>
        <Link
          to="/courses"
          className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Course Catalogue
        </Link>
      </section>
    );
  }

  const resumeLessonId = progress?.lastLessonId || lessons[0]?._id;
  const startOrContinueLabel =
    progress?.lastLessonId || (progress?.completedLessonsCount ?? 0) > 0
      ? "Continue Learning"
      : "Start Course";
  const hasSubtitles = lessons.some((lesson) => (lesson.subtitles || []).length > 0);

  return (
    <section className="space-y-8">
      <Link
        to="/courses"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Courses
      </Link>

      <Card className="p-5 sm:p-7">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary">{course.category}</Badge>
              <Badge variant="neutral" className="capitalize">
                {course.level}
              </Badge>
              <Badge variant={course.requiredPlan === "free" ? "success" : "warning"} className="capitalize">
                {course.requiredPlan === "free" ? "Free Access" : `${course.requiredPlan} Plan`}
              </Badge>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                {course.title}
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                {course.description}
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                {getInitials(course.instructor?.name)}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {course.instructor?.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {course.instructor?.title}
                </p>
              </div>
            </div>

            {isAuthenticated && user?.isEmailVerified && progress ? (
              <div className="max-w-md space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-400">
                    Your progress ({progress.completedLessonsCount}/{lessons.length} lessons)
                  </span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {progress.completionPercentage}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${progress.completionPercentage}%` }}
                  />
                </div>
              </div>
            ) : null}

            <div className="pt-1">
              {isAuthenticated && user?.isEmailVerified && course.hasAccess === false ? (
                <Alert variant="warning" title={`Upgrade to ${course.requiredPlan} to watch`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      This course is included with the{" "}
                      <strong className="capitalize">{course.requiredPlan}</strong> subscription or
                      higher.
                    </span>
                    <Link
                      to="/plans"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Upgrade Plan
                    </Link>
                  </div>
                </Alert>
              ) : resumeLessonId ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to={`/courses/${course.slug}/learn/${resumeLessonId}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 dark:hover:bg-indigo-500"
                  >
                    <Play className="h-4 w-4" />
                    {startOrContinueLabel}
                  </Link>
                  <Link
                    to="/plans"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Compare Plans
                  </Link>
                </div>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-800">
              <img
                src={course.thumbnailUrl}
                alt={course.title}
                className="aspect-video w-full object-cover"
              />
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Course Highlights
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Lessons</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {course.lessonsCount} modules
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Total Runtime</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {formatDuration(course.totalDurationSeconds)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Subtitles</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {hasSubtitles ? "WebVTT (EN / ES)" : "Standard Audio"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Skill Level</dt>
                  <dd className="mt-0.5 font-semibold capitalize text-slate-900 dark:text-white">
                    {course.level}
                  </dd>
                </div>
              </dl>
              {course.instructor?.bio ? (
                <p className="mt-3 border-t border-slate-200/80 pt-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  {course.instructor.bio}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          icon={BookOpen}
          title={`Course Curriculum (${lessons.length} lessons)`}
          description="Select any lesson to launch the custom video player and resume where you left off."
        />
        <CardBody>
          {lessons.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No lessons available yet"
              description="Lessons for this course have not been published yet."
            />
          ) : (
            <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {lessons.map((lesson) => {
                const lessonProgress = lesson.progress;
                const isCompleted = lessonProgress?.completed;
                const resumeSec = lessonProgress?.lastPositionSeconds || 0;

                return (
                  <li
                    key={lesson._id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                            isCompleted
                              ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                              : "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          }`}
                        >
                          {lesson.order}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {lesson.title}
                        </h3>
                        {isCompleted ? (
                          <Badge variant="success" size="sm">
                            <CheckCircle2 className="h-3 w-3" />
                            Completed
                          </Badge>
                        ) : resumeSec > 0 ? (
                          <Badge variant="primary" size="sm">
                            Resume at {formatDuration(resumeSec)}
                          </Badge>
                        ) : null}
                      </div>

                      {lesson.description ? (
                        <p className="pl-8 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {lesson.description}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-4 pl-8 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDuration(lesson.durationSeconds)}
                        </span>
                        {lesson.subtitles?.length > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <Subtitles className="h-3 w-3" />
                            {lesson.subtitles.map((s) => s.label).join(", ")}
                          </span>
                        ) : null}
                      </div>

                      {lesson.durationSeconds > 0 && (isCompleted || resumeSec > 0) ? (
                        <div className="max-w-xs pl-8 pt-0.5">
                          <div className="h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                isCompleted ? "bg-emerald-500" : "bg-indigo-500"
                              }`}
                              style={{
                                width: `${
                                  isCompleted
                                    ? 100
                                    : Math.min(
                                        100,
                                        Math.round((resumeSec / lesson.durationSeconds) * 100)
                                      )
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <Link
                      to={`/courses/${course.slug}/learn/${lesson._id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Play className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      {resumeSec > 0 && !isCompleted ? "Resume" : "Watch"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <CommentSection
        courseId={course._id}
        title="Course Discussion"
        subtitle="Discuss course topics, @mention peers, and manage multilingual replies."
      />
    </section>
  );
}
