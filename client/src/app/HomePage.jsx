import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  Globe,
  MonitorPlay,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Video,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/common/Badge";
import { Card, CardBody } from "@/components/common/Card";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/features/auth/useAuth";
import { CourseCard } from "@/features/courses/CourseCard";
import { fetchCourses } from "@/features/courses/courses.api";
import { checkApiHealth } from "@/services/api";
import { formatDuration } from "@/utils/formatters";

const PLATFORM_BENEFITS = [
  {
    title: "Custom HD Player & Resume",
    description:
      "Adaptive player controls, variable speeds, WebVTT subtitles, keyboard shortcuts, and automatic MongoDB resume progress.",
    icon: MonitorPlay,
  },
  {
    title: "Controlled Offline Downloads",
    description:
      "Plan-based daily download limits with duplicate prevention, atomic quota enforcement, and resumable retry tracking.",
    icon: Download,
  },
  {
    title: "Real-Time WebRTC Meetings",
    description:
      "One-to-one and small-group study rooms featuring screen sharing, live chat, raise hand, and host moderation.",
    icon: Video,
  },
  {
    title: "Multilingual Q&A & Security",
    description:
      "Threaded discussions with @mentions, translation caching, email OTP verification, trusted devices, and IST auto-theming.",
    icon: Globe,
  },
];

export function HomePage() {
  const { isAuthenticated, user } = useAuth();
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState("");
  const [healthLoading, setHealthLoading] = useState(true);
  const [refreshCount, setRefreshCount] = useState(0);

  const [courses, setCourses] = useState([]);
  const [coursesLoading, setCoursesLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    checkApiHealth(controller.signal)
      .then((data) => {
        setHealth(data);
        setHealthError("");
      })
      .catch((err) => {
        if (err.name === "CanceledError" || err.code === "ERR_CANCELED") {
          return;
        }
        setHealth(null);
        setHealthError(err.response?.data?.message || err.message || "Unable to reach API");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setHealthLoading(false);
        }
      });

    return () => controller.abort();
  }, [refreshCount]);

  useEffect(() => {
    const controller = new AbortController();

    fetchCourses({}, controller.signal)
      .then((payload) => {
        setCourses(payload.data?.courses || []);
      })
      .catch(() => {
        setCourses([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCoursesLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  function handleRefreshHealth() {
    setHealthLoading(true);
    setHealthError("");
    setRefreshCount((count) => count + 1);
  }

  const featuredLead = courses[0] || null;
  const totalLessons = courses.reduce((sum, item) => sum + (item.lessonsCount || 0), 0);

  return (
    <div className="ls-enter space-y-12">
      <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900/80 dark:shadow-none sm:p-8 lg:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <Badge variant="primary">
              <Sparkles className="h-3 w-3" />
              Structured Engineering Curriculum
            </Badge>

            <div className="space-y-3">
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                Build production engineering skills with focused video courses and live collaboration.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                LearnStream combines structured full-stack modules, progress-synced playback,
                subscription access controls, and real-time study rooms in one cohesive platform.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/courses"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 dark:hover:bg-indigo-500"
              >
                <BookOpen className="h-4 w-4" />
                Explore Courses
                <ArrowRight className="h-4 w-4" />
              </Link>

              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Dashboard ({user?.name})
                </Link>
              ) : (
                <Link
                  to="/plans"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Compare Plans
                </Link>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Email OTP &amp; Trusted Devices
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Razorpay Test Subscriptions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                IST Adaptive Light/Dark Theme
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            {featuredLead ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/70">
                <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                  <img
                    src={featuredLead.thumbnailUrl}
                    alt={featuredLead.title}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-slate-950/80 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                    Featured Track
                  </span>
                </div>
                <div className="space-y-3 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      {featuredLead.category}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {featuredLead.lessonsCount} lessons &middot;{" "}
                      {formatDuration(featuredLead.totalDurationSeconds)}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {featuredLead.title}
                  </h2>
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {featuredLead.subtitle || featuredLead.description}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      By {featuredLead.instructor?.name}
                    </span>
                    <Link
                      to={`/courses/${featuredLead.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                    >
                      View Curriculum
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <Card>
                <CardBody className="flex min-h-[220px] items-center justify-center">
                  <Spinner label="Loading featured track..." />
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Curriculum Catalogue
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Featured Courses ({courses.length})
            </h2>
          </div>
          <Link
            to="/courses"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            View all courses
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {coursesLoading ? (
          <Card>
            <CardBody className="flex min-h-[180px] items-center justify-center">
              <Spinner label="Loading courses..." />
            </CardBody>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {courses.slice(0, 3).map((course) => (
              <CourseCard key={course._id} course={course} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Platform Capabilities
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Everything built into one learning workflow
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                className="p-5 transition duration-150 hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-slate-700"
              >
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.description}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      <section>
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-indigo-600 dark:bg-slate-800 dark:text-indigo-400">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live Platform Status
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {courses.length} active courses &middot; {totalLessons} published lessons
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRefreshHealth}
              disabled={healthLoading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? "animate-spin" : ""}`} />
              {healthLoading ? "Checking..." : "Refresh Status"}
            </button>
          </div>

          {healthError ? (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              Backend unreachable: {healthError}
            </div>
          ) : health ? (
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  API Status
                </dt>
                <dd
                  className={`mt-1 text-sm font-semibold ${
                    health.status === "ok"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {health.status}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Database className="h-3.5 w-3.5" />
                  MongoDB
                </dt>
                <dd
                  className={`mt-1 text-sm font-semibold ${
                    health.database === "connected"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {health.database}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Environment
                </dt>
                <dd className="mt-1 text-sm font-semibold capitalize text-slate-800 dark:text-slate-200">
                  {health.environment}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              Checking backend health...
            </p>
          )}
        </Card>
      </section>
    </div>
  );
}
