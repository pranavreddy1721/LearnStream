import { BookOpen, Clock, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/common/Badge";
import { formatDuration } from "@/utils/formatters";

function getInitials(name) {
  return String(name || "I")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export function CourseCard({ course }) {
  const progress = course.progress;
  const hasProgress = progress && progress.completionPercentage > 0;
  const requiredPlan = course.requiredPlan || "free";
  const isLocked = course.hasAccess === false;

  return (
    <Link
      to={`/courses/${course.slug}`}
      className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none dark:hover:border-indigo-500/50"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
        <img
          src={course.thumbnailUrl}
          alt={course.title}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
        <span className="absolute right-3 top-3 rounded-full border border-white/15 bg-slate-950/80 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-100 backdrop-blur-xs">
          {course.level}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="primary" size="sm">
              {course.category}
            </Badge>
            <Badge
              variant={requiredPlan === "free" ? "success" : isLocked ? "warning" : "primary"}
              size="sm"
              className="capitalize"
            >
              {isLocked ? <Lock className="h-3 w-3" /> : null}
              {requiredPlan === "free" ? "Free" : `${requiredPlan} Plan`}
            </Badge>
          </div>

          <h3 className="text-base font-semibold leading-snug text-slate-900 transition group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
            {course.title}
          </h3>
          <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {course.subtitle || course.description}
          </p>
        </div>

        <div className="space-y-3 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
          {hasProgress ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  Course progress
                </span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {progress.completionPercentage}%
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${progress.completionPercentage}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex min-w-0 items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {getInitials(course.instructor?.name)}
              </span>
              <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                {course.instructor?.name}
              </span>
            </span>

            <div className="flex shrink-0 items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <BookOpen className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                {course.lessonsCount}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                {formatDuration(course.totalDurationSeconds)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
