import axios from "axios";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Palette,
  Play,
  TrendingUp,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { DashboardSkeleton } from "@/components/common/Skeleton";
import { StatCard } from "@/components/common/StatCard";
import { CourseCard } from "@/features/courses/CourseCard";
import { fetchCourseDetails, fetchCourses } from "@/features/courses/courses.api";
import { fetchDownloadHistory } from "@/features/downloads/downloads.api";
import { fetchMyMeetings } from "@/features/meetings/meetings.api";
import { fetchMySubscription } from "@/features/subscriptions/subscriptions.api";
import { ThemeSwitcher } from "@/features/theme/ThemeSwitcher";
import { useTheme } from "@/features/theme/useTheme";
import { formatDuration } from "@/utils/formatters";
import { fetchLoginHistory } from "./auth.api";
import { useAuth } from "./useAuth";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatWatchSummary(totalSeconds = 0) {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (safe < 60) {
    return `${safe}s`;
  }
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m ${safe % 60}s`;
}

function CircularProgress({ percentage }) {
  const clamped = Math.min(100, Math.max(0, Math.round(percentage || 0)));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 104 104" aria-hidden="true">
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          strokeWidth="9"
          className="stroke-slate-200 dark:stroke-slate-800"
        />
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="stroke-indigo-600 transition-all duration-300 dark:stroke-indigo-400"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-bold text-slate-900 dark:text-white">{clamped}%</span>
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Overall
        </span>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const {
    preference: themePreference,
    resolvedTheme,
    source: themeSource,
    themeError,
  } = useTheme();

  const [courses, setCourses] = useState([]);
  const [courseDetailsMap, setCourseDetailsMap] = useState({});
  const [subscription, setSubscription] = useState(null);
  const [downloads, setDownloads] = useState([]);
  const [loginHistory, setLoginHistory] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      try {
        const baseRequests = [fetchCourses({}, controller.signal).catch(() => null)];
        if (user?.isEmailVerified) {
          baseRequests.push(
            fetchMySubscription(controller.signal).catch(() => null),
            fetchDownloadHistory(5, controller.signal).catch(() => null),
            fetchLoginHistory(5, controller.signal).catch(() => null),
            fetchMyMeetings(controller.signal).catch(() => null)
          );
        }

        const [coursesRes, subRes, downloadsRes, loginsRes, meetingsRes] =
          await Promise.all(baseRequests);

        if (controller.signal.aborted) return;

        const catalog = coursesRes?.data?.courses || [];
        setCourses(catalog);
        setSubscription(subRes?.data?.subscription || null);
        setDownloads(downloadsRes?.data?.records || []);
        setLoginHistory(loginsRes?.data?.history || []);
        setMeetings(meetingsRes?.data?.meetings || []);

        // Load lesson-level progress for accessible courses so watch time and active lesson titles are exact
        const accessible = catalog.filter((course) => course.hasAccess !== false);
        if (accessible.length > 0 && user?.isEmailVerified) {
          const detailResults = await Promise.all(
            accessible.map((course) =>
              fetchCourseDetails(course.slug, controller.signal)
                .then((res) => [course.slug, res.data])
                .catch(() => [course.slug, null])
            )
          );
          if (!controller.signal.aborted) {
            const map = {};
            for (const [slug, detail] of detailResults) {
              if (detail) map[slug] = detail;
            }
            setCourseDetailsMap(map);
          }
        }
      } catch (err) {
        if (!axios.isCancel(err)) {
          setCourses([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadDashboard();
    return () => controller.abort();
  }, [user?.isEmailVerified]);

  const metrics = useMemo(() => {
    const accessibleCourses = courses.filter((course) => course.hasAccess !== false);
    const enrolledCount = accessibleCourses.length;

    let completedLessons = 0;
    let totalLessons = 0;
    let totalWatchSeconds = 0;
    let remainingLearningSeconds = 0;

    for (const course of accessibleCourses) {
      const detail = courseDetailsMap[course.slug];
      if (detail?.lessons?.length) {
        totalLessons += detail.lessons.length;
        for (const lesson of detail.lessons) {
          const done = Boolean(lesson.progress?.completed);
          const pos = lesson.progress?.lastPositionSeconds || 0;
          const dur = lesson.durationSeconds || 0;
          if (done) {
            completedLessons += 1;
            totalWatchSeconds += Math.max(pos, dur);
          } else {
            totalWatchSeconds += Math.min(pos, dur || pos);
            remainingLearningSeconds += Math.max(0, dur - pos);
          }
        }
      } else {
        totalLessons += course.lessonsCount || 0;
        completedLessons += course.progress?.completedLessonsCount || 0;
        remainingLearningSeconds += course.totalDurationSeconds || 0;
      }
    }

    const overallProgress =
      totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0;

    // Pick primary Continue Learning course: most recently watched accessible course, else first accessible
    const sortedAccessible = [...accessibleCourses].sort((a, b) => {
      const aTime = a.progress?.lastWatchedAt ? new Date(a.progress.lastWatchedAt).getTime() : 0;
      const bTime = b.progress?.lastWatchedAt ? new Date(b.progress.lastWatchedAt).getTime() : 0;
      return bTime - aTime;
    });

    const leadCourse = sortedAccessible[0] || null;
    let continueLearning = null;

    if (leadCourse) {
      const detail = courseDetailsMap[leadCourse.slug];
      const lessonsList = detail?.lessons || [];
      const currentLesson =
        lessonsList.find((item) => item._id === leadCourse.progress?.lastLessonId) ||
        lessonsList.find((item) => !item.progress?.completed) ||
        lessonsList[0] ||
        null;

      const courseRemainingSeconds = lessonsList.reduce((acc, lesson) => {
        if (lesson.progress?.completed) return acc;
        const pos = lesson.progress?.lastPositionSeconds || 0;
        return acc + Math.max(0, (lesson.durationSeconds || 0) - pos);
      }, 0);

      continueLearning = {
        course: leadCourse,
        currentLesson,
        completedCount: leadCourse.progress?.completedLessonsCount ?? 0,
        totalCount: lessonsList.length || leadCourse.lessonsCount || 0,
        percentage: leadCourse.progress?.completionPercentage ?? 0,
        remainingSeconds: detail ? courseRemainingSeconds : leadCourse.totalDurationSeconds || 0,
        resumePath: currentLesson
          ? `/courses/${leadCourse.slug}/learn/${currentLesson._id}`
          : `/courses/${leadCourse.slug}`,
      };
    }

    // Build upcoming lessons from active live meetings + next queued uncompleted lessons
    const upcomingItems = [];
    for (const meeting of meetings) {
      if (meeting.status === "active") {
        upcomingItems.push({
          id: `meeting-${meeting.meetingId}`,
          type: "Live Meeting",
          title: meeting.title,
          subtitle: `${meeting.activeParticipantCount}/${meeting.maxParticipants} live · ${meeting.meetingId}`,
          to: `/meetings/${meeting.meetingId}`,
          cta: "Join Room",
        });
      }
    }
    for (const course of sortedAccessible) {
      const detail = courseDetailsMap[course.slug];
      const nextUnfinished = detail?.lessons?.find((lesson) => !lesson.progress?.completed);
      if (nextUnfinished) {
        upcomingItems.push({
          id: `lesson-${nextUnfinished._id}`,
          type: course.title,
          title: `Lesson ${nextUnfinished.order}: ${nextUnfinished.title}`,
          subtitle: `Duration: ${formatDuration(nextUnfinished.durationSeconds)}`,
          to: `/courses/${course.slug}/learn/${nextUnfinished._id}`,
          cta: "Watch",
        });
      }
    }

    // Recommended courses: prioritize courses not yet completed (or requiring higher tier for discovery)
    const recommendedCourses = courses
      .filter((course) => (course.progress?.completionPercentage ?? 0) < 100)
      .slice(0, 3);

    return {
      enrolledCount,
      completedLessons,
      totalLessons,
      overallProgress,
      totalWatchSeconds,
      remainingLearningSeconds,
      continueLearning,
      upcomingItems: upcomingItems.slice(0, 4),
      recommendedCourses: recommendedCourses.length > 0 ? recommendedCourses : courses.slice(0, 3),
    };
  }, [courses, courseDetailsMap, meetings]);

  const recentActivity = useMemo(() => {
    const items = [];

    for (const course of courses) {
      if (course.progress?.lastWatchedAt) {
        items.push({
          id: `watch-${course._id}`,
          label:
            course.progress.completionPercentage === 100
              ? `Completed ${course.title}`
              : `Watched ${course.title}`,
          meta: `${course.progress.completionPercentage}% complete`,
          timestamp: course.progress.lastWatchedAt,
          to: course.progress.lastLessonId
            ? `/courses/${course.slug}/learn/${course.progress.lastLessonId}`
            : `/courses/${course.slug}`,
          badge: "Learning",
          variant: "primary",
        });
      }
    }

    for (const dl of downloads) {
      items.push({
        id: `dl-${dl._id}`,
        label: `Download: ${dl.lesson?.title || dl.fileName}`,
        meta: `${dl.course?.title || "Course"} · ${dl.status}`,
        timestamp: dl.completedAt || dl.createdAt,
        to: "/downloads",
        badge: "Download",
        variant: dl.status === "completed" ? "success" : "warning",
      });
    }

    for (const entry of loginHistory) {
      items.push({
        id: `auth-${entry._id}`,
        label: `Sign-in (${entry.status.replace("_", " ")})`,
        meta: `${entry.deviceName} · ${entry.browser}`,
        timestamp: entry.createdAt,
        to: "/security",
        badge: "Security",
        variant: entry.status === "success" ? "neutral" : "warning",
      });
    }

    return items
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 6);
  }, [courses, downloads, loginHistory]);

  return (
    <section className="ls-enter space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#0f1623] dark:shadow-none sm:p-6">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Student Workspace
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-[26px]">
            Welcome back, {user?.name}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Continue your learning journey and track your module progress in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/courses"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 dark:hover:bg-indigo-500"
          >
            <BookOpen className="h-4 w-4" />
            Explore Courses
          </Link>
          {user?.isEmailVerified ? (
            <Link
              to="/meetings"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:shadow-none dark:hover:bg-slate-700/80"
            >
              <Video className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Join Meetings
            </Link>
          ) : null}
        </div>
      </div>

      {!user?.isEmailVerified ? (
        <Alert variant="warning" title="Email verification required">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Verify your email address to unlock course playback, downloads, billing, and WebRTC
              meetings.
            </span>
            <Link
              to="/verify-email"
              state={{ email: user?.email }}
              className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
            >
              Verify Email
            </Link>
          </div>
        </Alert>
      ) : null}

      {loading ? (
        <DashboardSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Enrolled Courses"
              value={metrics.enrolledCount}
              hint={`${courses.length} total courses in catalogue`}
              icon={BookOpen}
              tone="indigo"
            />
            <StatCard
              label="Lessons Completed"
              value={metrics.completedLessons}
              hint={`Out of ${metrics.totalLessons} accessible lessons`}
              icon={CheckCircle2}
              tone="emerald"
            />
            <StatCard
              label="Overall Progress"
              value={`${metrics.overallProgress}%`}
              hint="Across enrolled courses"
              icon={TrendingUp}
              tone="indigo"
            />
            <StatCard
              label="Total Watch Time"
              value={formatWatchSummary(metrics.totalWatchSeconds)}
              hint="Tracked from saved lesson progress"
              icon={Clock}
              tone="sky"
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8">
              <Card className="h-full">
                <CardHeader
                  icon={Play}
                  title="Continue Learning"
                  description="Pick up right where your saved playback position left off."
                  actions={
                    <Link
                      to="/my-learning"
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                    >
                      My Learning &rarr;
                    </Link>
                  }
                />
                <CardBody>
                  {metrics.continueLearning ? (
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                      <div className="w-full shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-800 sm:w-56">
                        <img
                          src={metrics.continueLearning.course.thumbnailUrl}
                          alt={metrics.continueLearning.course.title}
                          className="aspect-video w-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="primary" size="sm">
                            {metrics.continueLearning.course.category}
                          </Badge>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {metrics.continueLearning.remainingSeconds > 0
                              ? `${formatDuration(metrics.continueLearning.remainingSeconds)} remaining`
                              : "Completed"}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                            {metrics.continueLearning.course.title}
                          </h3>
                          {metrics.continueLearning.currentLesson ? (
                            <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
                              Current Lesson: {metrics.continueLearning.currentLesson.order}.{" "}
                              {metrics.continueLearning.currentLesson.title}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 dark:text-slate-400">
                              {metrics.continueLearning.completedCount} /{" "}
                              {metrics.continueLearning.totalCount} lessons completed
                            </span>
                            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                              {metrics.continueLearning.percentage}%
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-indigo-600 transition-all"
                              style={{ width: `${metrics.continueLearning.percentage}%` }}
                            />
                          </div>
                        </div>

                        <div className="pt-1">
                          <Link
                            to={metrics.continueLearning.resumePath}
                            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                          >
                            <Play className="h-3.5 w-3.5" />
                            {metrics.continueLearning.percentage > 0 ? "Resume" : "Start Lesson"}
                          </Link>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <EmptyState
                      icon={BookOpen}
                      title="No active course yet"
                      description="Browse the course catalogue to start your first module."
                      action={
                        <Link
                          to="/courses"
                          className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Browse Courses
                        </Link>
                      }
                    />
                  )}
                </CardBody>
              </Card>
            </div>

            <div className="min-w-0 lg:col-span-4">
              <Card className="h-full">
                <CardHeader icon={TrendingUp} title="Learning Progress" />
                <CardBody className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
                  <CircularProgress percentage={metrics.overallProgress} />

                  <dl className="w-full min-w-0 flex-1 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                      <dt className="text-slate-500 dark:text-slate-400">Enrolled courses</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {metrics.enrolledCount}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                      <dt className="text-slate-500 dark:text-slate-400">Completed lessons</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {metrics.completedLessons} / {metrics.totalLessons}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                      <dt className="text-slate-500 dark:text-slate-400">Remaining time</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">
                        {formatWatchSummary(metrics.remainingLearningSeconds)}
                      </dd>
                    </div>
                  </dl>
                </CardBody>
              </Card>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-4 lg:col-span-8">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white sm:text-lg">
                    Recommended Courses
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Structured paths tailored from the LearnStream curriculum.
                  </p>
                </div>
                <Link
                  to="/courses"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {metrics.recommendedCourses.map((course) => (
                  <CourseCard key={course._id} course={course} />
                ))}
              </div>
            </div>

            <div className="min-w-0 space-y-6 lg:col-span-4">
              <Card>
                <CardHeader icon={Crown} title="Subscription" />
                <CardBody className="space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Current Plan</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                        {subscription?.plan?.name || subscription?.planCode || "Free"}
                      </p>
                    </div>
                    <Badge
                      variant={
                        subscription?.status === "expired"
                          ? "danger"
                          : subscription?.cancelAtPeriodEnd
                            ? "warning"
                            : "success"
                      }
                      className="capitalize"
                    >
                      {subscription?.cancelAtPeriodEnd
                        ? "Cancels at expiry"
                        : subscription?.status || "Active"}
                    </Badge>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-slate-500 dark:text-slate-400">Expiry Date</p>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {subscription?.expiresAt
                        ? formatDate(subscription.expiresAt)
                        : "No expiration (Free tier)"}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/billing"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 font-semibold text-white transition hover:bg-indigo-700"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Manage Plan
                    </Link>
                    <Link
                      to="/plans"
                      className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      Compare Tiers
                    </Link>
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  icon={Palette}
                  title="Appearance &amp; IST Schedule"
                  description="Light 5 AM–11:59 AM · Dark 12 PM–4:59 AM IST"
                />
                <CardBody className="space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-600 dark:text-slate-400">Mode</span>
                    <ThemeSwitcher />
                  </div>
                  {themeError ? <Alert variant="error">{themeError}</Alert> : null}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saved:{" "}
                    <strong className="capitalize text-slate-700 dark:text-slate-200">
                      {themePreference === "auto" ? "Automatic (IST)" : themePreference}
                    </strong>{" "}
                    · Active:{" "}
                    <strong className="capitalize text-indigo-600 dark:text-indigo-400">
                      {resolvedTheme}
                    </strong>{" "}
                    ({themeSource === "manual" ? "Manual override" : "Asia/Kolkata schedule"})
                  </p>
                </CardBody>
              </Card>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                icon={CalendarClock}
                title="Upcoming Lessons &amp; Sessions"
                description="Next queued course modules and active live study rooms."
              />
              <CardBody>
                {metrics.upcomingItems.length === 0 ? (
                  <EmptyState
                    icon={CalendarClock}
                    title="No upcoming lessons queued"
                    description="Start a course or create a study meeting to see your next sessions here."
                    action={
                      <Link
                        to="/meetings"
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Open Meetings
                      </Link>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {metrics.upcomingItems.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                            {item.type}
                          </span>
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                            {item.title}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {item.subtitle}
                          </p>
                        </div>
                        <Link
                          to={item.to}
                          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          {item.cta}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                icon={Activity}
                title="Recent Activity"
                description="Real course watches, lesson downloads, and account sign-ins."
              />
              <CardBody>
                {recentActivity.length === 0 ? (
                  <EmptyState
                    icon={Activity}
                    title="No recent activity yet"
                    description="Your watched lessons, downloads, and security logs will appear here."
                  />
                ) : (
                  <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {recentActivity.map((event) => (
                      <li
                        key={event.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Badge variant={event.variant} size="sm">
                              {event.badge}
                            </Badge>
                            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                              {event.label}
                            </p>
                          </div>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {event.meta} &middot; {formatDateTime(event.timestamp)}
                          </p>
                        </div>
                        <Link
                          to={event.to}
                          className="shrink-0 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          View
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </section>
  );
}
