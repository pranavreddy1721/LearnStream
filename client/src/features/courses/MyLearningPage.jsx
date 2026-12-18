import axios from "axios";
import { BookOpen, CheckCircle2, Clock, GraduationCap, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { fetchCourses } from "@/features/courses/courses.api";
import { extractApiError } from "@/services/api";
import { formatDuration } from "@/utils/formatters";

export function MyLearningPage() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all");

  useEffect(() => {
    const controller = new AbortController();

    fetchCourses({}, controller.signal)
      .then((payload) => {
        setCourses(payload.data?.courses || []);
        setError("");
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setError(extractApiError(err, "Unable to load your courses").message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const accessibleCourses = courses.filter((course) => course.hasAccess !== false);
  const inProgress = accessibleCourses.filter(
    (course) =>
      (course.progress?.completionPercentage ?? 0) > 0 &&
      (course.progress?.completionPercentage ?? 0) < 100
  );
  const completed = accessibleCourses.filter(
    (course) => (course.progress?.completionPercentage ?? 0) === 100
  );

  const visibleCourses =
    tab === "in_progress" ? inProgress : tab === "completed" ? completed : accessibleCourses;

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Personal Progress"
        title="My Learning"
        icon={GraduationCap}
        description="Track every accessible course, resume active modules, and monitor completed lessons."
        actions={
          <Link
            to="/courses"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            Explore Catalogue
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: `Enrolled (${accessibleCourses.length})` },
          { id: "in_progress", label: `In Progress (${inProgress.length})` },
          { id: "completed", label: `Completed (${completed.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              tab === item.id
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <Card className="flex min-h-[220px] items-center justify-center">
          <Spinner label="Loading your learning library..." />
        </Card>
      ) : visibleCourses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses in this view"
          description={
            tab === "completed"
              ? "Complete all lessons in a course to see it listed here."
              : "Start any course from the catalogue to track your lesson progress."
          }
          action={
            <Link
              to="/courses"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Browse Courses
            </Link>
          }
        />
      ) : (
        <Card>
          <CardHeader icon={GraduationCap} title={`Courses (${visibleCourses.length})`} />
          <CardBody>
            <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {visibleCourses.map((course) => {
                const pct = course.progress?.completionPercentage ?? 0;
                const completedCount = course.progress?.completedLessonsCount ?? 0;
                const resumeTarget = course.progress?.lastLessonId
                  ? `/courses/${course.slug}/learn/${course.progress.lastLessonId}`
                  : `/courses/${course.slug}`;

                return (
                  <li
                    key={course._id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <img
                        src={course.thumbnailUrl}
                        alt={course.title}
                        className="hidden h-16 w-28 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-800 sm:block"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="primary" size="sm">
                            {course.category}
                          </Badge>
                          {pct === 100 ? (
                            <Badge variant="success" size="sm">
                              <CheckCircle2 className="h-3 w-3" />
                              Completed
                            </Badge>
                          ) : null}
                        </div>
                        <Link
                          to={`/courses/${course.slug}`}
                          className="block truncate text-sm font-semibold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                        >
                          {course.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                          <span>
                            {completedCount} / {course.lessonsCount} lessons completed
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDuration(course.totalDurationSeconds)}
                          </span>
                        </div>
                        <div className="flex max-w-sm items-center gap-2.5 pt-0.5">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                pct === 100 ? "bg-emerald-500" : "bg-indigo-600"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                            {pct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <Link
                      to={resumeTarget}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {pct > 0 && pct < 100 ? "Resume" : pct === 100 ? "Review" : "Start"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      )}
    </section>
  );
}
