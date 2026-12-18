import axios from "axios";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  Lock,
  Play,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { Spinner } from "@/components/common/Spinner";
import { CommentSection } from "@/features/comments/CommentSection";
import {
  fetchCourseDetails,
  getLessonStreamUrl,
  getLessonSubtitleUrl,
  issueLessonStreamToken,
  saveLessonProgress,
  updateLessonCompletion,
} from "@/features/courses/courses.api";
import {
  fetchDownloadQuota,
  performLessonDownload,
} from "@/features/downloads/downloads.api";
import { extractApiError } from "@/services/api";
import { formatDuration } from "@/utils/formatters";
import { VideoPlayer } from "./VideoPlayer";

export function CoursePlayerPage() {
  const { slug, lessonId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [course, setCourse] = useState(null);
  const [lessons, setLessons] = useState([]);
  const [progress, setProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progressError, setProgressError] = useState("");
  const [theaterMode, setTheaterMode] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [togglingComplete, setTogglingComplete] = useState(false);
  const [autoplayCountdown, setAutoplayCountdown] = useState(null);
  const [quota, setQuota] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [streamSession, setStreamSession] = useState({
    lessonId: null,
    token: null,
    error: "",
  });
  const renewalPromiseRef = useRef(null);
  const downloadAbortRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetchCourseDetails(slug, controller.signal),
      fetchDownloadQuota(controller.signal).catch(() => null),
    ])
      .then(([payload, quotaPayload]) => {
        setCourse(payload.data?.course || null);
        setLessons(payload.data?.lessons || []);
        setProgress(payload.data?.progress || null);
        if (quotaPayload?.data?.quota) {
          setQuota(quotaPayload.data.quota);
        }
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return;
        }
        setError(extractApiError(err, "Unable to load course workspace").message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      downloadAbortRef.current?.abort();
    };
  }, [slug]);

  const activeLesson =
    lessons.find((item) => item._id === lessonId) ||
    lessons.find((item) => item._id === progress?.lastLessonId) ||
    lessons[0] ||
    null;

  const activeLessonId = activeLesson?._id || null;
  const hasCourseAccess = course?.hasAccess !== false;

  useEffect(() => {
    if (!activeLessonId || !hasCourseAccess) {
      return undefined;
    }

    const controller = new AbortController();

    issueLessonStreamToken(activeLessonId, null, controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) {
          setStreamSession({
            lessonId: activeLessonId,
            token: payload?.data?.token || null,
            error: "",
          });
        }
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return;
        }
        setStreamSession({
          lessonId: activeLessonId,
          token: null,
          error: extractApiError(err, "Unable to authorize video stream.").message,
        });
      });

    return () => controller.abort();
  }, [activeLessonId, hasCourseAccess]);

  const handleRenewStreamToken = useCallback(
    async ({ quality = null } = {}) => {
      if (!activeLessonId || !hasCourseAccess) {
        return null;
      }

      if (renewalPromiseRef.current) {
        return renewalPromiseRef.current;
      }

      const promise = issueLessonStreamToken(activeLessonId, { quality, renew: true })
        .then((payload) => {
          const nextToken = payload?.data?.token || null;
          setStreamSession({
            lessonId: activeLessonId,
            token: nextToken,
            error: nextToken ? "" : "Unable to authorize video stream.",
          });
          return nextToken;
        })
        .catch((err) => {
          const message = extractApiError(err, "Unable to authorize video stream.").message;
          setStreamSession({
            lessonId: activeLessonId,
            token: null,
            error: message,
          });
          return null;
        })
        .finally(() => {
          renewalPromiseRef.current = null;
        });

      renewalPromiseRef.current = promise;
      return promise;
    },
    [activeLessonId, hasCourseAccess]
  );

  const activeIndex = activeLesson
    ? lessons.findIndex((item) => item._id === activeLesson._id)
    : -1;
  const previousLesson = activeIndex > 0 ? lessons[activeIndex - 1] : null;
  const nextLesson =
    activeIndex >= 0 && activeIndex < lessons.length - 1 ? lessons[activeIndex + 1] : null;

  useEffect(() => {
    if (autoplayCountdown === null || !nextLesson) {
      return undefined;
    }

    if (autoplayCountdown <= 0) {
      const targetId = nextLesson._id;
      const timer = window.setTimeout(() => {
        setAutoplayCountdown(null);
        navigate(`/courses/${slug}/learn/${targetId}`, { state: { autoPlay: true } });
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const interval = window.setTimeout(() => {
      setAutoplayCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);

    return () => window.clearTimeout(interval);
  }, [autoplayCountdown, nextLesson, navigate, slug]);

  const applyProgressResponse = useCallback((updatedProgress) => {
    if (!updatedProgress) return;

    setProgress({
      lastLessonId: updatedProgress.lastLessonId,
      completedLessonsCount: updatedProgress.completedLessonsCount,
      completionPercentage: updatedProgress.completionPercentage,
      lastWatchedAt: updatedProgress.lastWatchedAt,
    });

    const mapById = new Map();
    for (const entry of updatedProgress.lessonProgress || []) {
      mapById.set(entry.lessonId, entry);
    }

    setLessons((prevLessons) =>
      prevLessons.map((lesson) => {
        const entry = mapById.get(lesson._id);
        if (!entry) return lesson;
        return {
          ...lesson,
          progress: {
            lastPositionSeconds: entry.lastPositionSeconds,
            completed: entry.completed,
            completedAt: entry.completedAt,
          },
        };
      })
    );
  }, []);

  const handleSaveProgress = useCallback(
    async (positionSeconds, durationSeconds) => {
      if (!course || !activeLesson) return;

      try {
        const payload = await saveLessonProgress(course._id, activeLesson._id, {
          positionSeconds: Number(positionSeconds.toFixed(1)),
          durationSeconds: Number((durationSeconds || activeLesson.durationSeconds).toFixed(1)),
        });
        applyProgressResponse(payload.data?.progress);
        setProgressError("");
      } catch (err) {
        setProgressError(extractApiError(err, "Unable to save video progress").message);
      }
    },
    [course, activeLesson, applyProgressResponse]
  );

  async function handleToggleComplete() {
    if (!course || !activeLesson) return;
    const nextCompleted = !activeLesson.progress?.completed;
    setTogglingComplete(true);
    setProgressError("");

    try {
      const payload = await updateLessonCompletion(course._id, activeLesson._id, nextCompleted);
      applyProgressResponse(payload.data?.progress);
    } catch (err) {
      setProgressError(extractApiError(err, "Unable to update lesson completion").message);
    } finally {
      setTogglingComplete(false);
    }
  }

  function handleVideoEnded() {
    if (autoplay && nextLesson) {
      setAutoplayCountdown(5);
    }
  }

  function goToLesson(targetLessonId, { autoPlay = false } = {}) {
    setAutoplayCountdown(null);
    setDownloadMessage("");
    setDownloadError("");
    navigate(`/courses/${slug}/learn/${targetLessonId}`, {
      state: autoPlay ? { autoPlay: true } : undefined,
    });
  }

  async function handleDownloadLesson() {
    if (!activeLesson) return;
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    setDownloading(true);
    setDownloadMessage("");
    setDownloadError("");

    try {
      const result = await performLessonDownload(activeLesson._id, {
        signal: controller.signal,
      });
      if (result.quota) {
        setQuota(result.quota);
      }
      setDownloadMessage(
        `Saved ${result.fileName} (${result.quota?.remainingToday ?? 0}/${
          result.quota?.dailyLimit ?? 1
        } downloads remaining today).`
      );
    } catch (err) {
      if (axios.isCancel(err)) {
        setDownloadError("Download cancelled. You can retry without losing daily quota.");
      } else {
        setDownloadError(extractApiError(err, "Unable to download lesson video").message);
      }
    } finally {
      if (downloadAbortRef.current === controller) {
        setDownloading(false);
      }
    }
  }

  function handleCancelDownload() {
    downloadAbortRef.current?.abort();
  }

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <Spinner size="lg" label="Loading lesson player..." />
      </div>
    );
  }

  if (error || !course || !activeLesson) {
    return (
      <section className="space-y-4">
        <Alert variant="error">{error || "Course lesson could not be loaded."}</Alert>
        <Link
          to="/courses"
          className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Course Catalogue
        </Link>
      </section>
    );
  }

  if (course.hasAccess === false) {
    return (
      <section className="mx-auto max-w-xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:shadow-none">
        <Alert variant="warning" title="Subscription upgrade required">
          <strong>{course.title}</strong> requires a{" "}
          <span className="font-semibold capitalize">{course.requiredPlan}</span> plan or higher.
        </Alert>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/plans"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
          >
            <Lock className="h-4 w-4" />
            View Plans &amp; Upgrade
          </Link>
          <Link
            to={`/courses/${course.slug}`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Back to Course
          </Link>
        </div>
      </section>
    );
  }

  const activeStreamToken =
    streamSession.lessonId === activeLesson._id ? streamSession.token : null;
  const isAuthorizingStream =
    streamSession.lessonId !== activeLesson._id && !streamSession.error;
  const streamTokenError =
    streamSession.lessonId === activeLesson._id ? streamSession.error : "";

  const subtitleTracks = activeStreamToken
    ? (activeLesson.subtitles || []).map((track) => ({
        ...track,
        src: getLessonSubtitleUrl(activeLesson._id, track.lang, activeStreamToken),
      }))
    : [];

  const qualitySources = activeStreamToken
    ? (activeLesson.videoSources || []).map((source) => ({
        quality: source.quality,
        label: source.label,
        allowed: source.allowed !== false,
        src: getLessonStreamUrl(activeLesson._id, {
          quality: source.quality,
          streamToken: activeStreamToken,
        }),
      }))
    : [];

  const isCompleted = Boolean(activeLesson.progress?.completed);
  const resumeSeconds = activeLesson.progress?.lastPositionSeconds || 0;

  return (
    <section className="ls-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-slate-800">
        <div className="min-w-0 space-y-1">
          <Link
            to={`/courses/${course.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {course.title}
            {course.instructor?.name ? ` · ${course.instructor.name}` : ""}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {activeLesson.order}. {activeLesson.title}
            </h1>
            {activeLesson.isSampleAsset ? <Badge variant="neutral">Sample Test Video</Badge> : null}
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:shadow-none">
          <input
            type="checkbox"
            checked={autoplay}
            onChange={(e) => setAutoplay(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 bg-white text-indigo-600 dark:border-slate-700 dark:bg-slate-950 dark:text-indigo-500"
          />
          Autoplay next lesson
        </label>
      </div>

      {progressError ? <Alert variant="warning">{progressError}</Alert> : null}
      {streamTokenError ? <Alert variant="error">{streamTokenError}</Alert> : null}

      <div className={`grid gap-6 ${theaterMode ? "grid-cols-1" : "xl:grid-cols-12"}`}>
        <div className={`min-w-0 space-y-4 ${theaterMode ? "" : "xl:col-span-8"}`}>
          {isAuthorizingStream ? (
            <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-slate-300 bg-slate-950 text-slate-200 dark:border-slate-800">
              <Spinner label="Authorizing video stream..." />
            </div>
          ) : (
            <VideoPlayer
              key={activeLesson._id}
              src={
                activeStreamToken
                  ? getLessonStreamUrl(activeLesson._id, { streamToken: activeStreamToken })
                  : ""
              }
            sources={qualitySources}
            title={activeLesson.title}
            subtitles={subtitleTracks}
            initialPositionSeconds={resumeSeconds}
            autoPlayOnLoad={Boolean(location.state?.autoPlay)}
            playbackRate={playbackRate}
            onPlaybackRateChange={setPlaybackRate}
            theaterMode={theaterMode}
            onToggleTheaterMode={() => setTheaterMode((prev) => !prev)}
            onSaveProgress={handleSaveProgress}
            onRenewStreamToken={handleRenewStreamToken}
            onEnded={handleVideoEnded}
            autoplayNext={
              autoplayCountdown !== null && nextLesson
                ? {
                    lessonTitle: nextLesson.title,
                    secondsRemaining: autoplayCountdown,
                    onPlayNow: () => goToLesson(nextLesson._id, { autoPlay: true }),
                    onCancel: () => setAutoplayCountdown(null),
                  }
                : null
            }
          />
          )}

          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                disabled={!previousLesson}
                onClick={() => previousLesson && goToLesson(previousLesson._id)}
                className="px-3 py-2 text-xs"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={!nextLesson}
                onClick={() => nextLesson && goToLesson(nextLesson._id)}
                className="px-3 py-2 text-xs"
              >
                Next Lesson
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {downloading ? (
                <Button
                  variant="danger"
                  onClick={handleCancelDownload}
                  className="text-xs"
                >
                  <X className="h-4 w-4" />
                  Cancel Download
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={handleDownloadLesson}
                  className="text-xs"
                >
                  <Download className="h-4 w-4" />
                  Download ({quota ? `${quota.remainingToday}/${quota.dailyLimit} left` : "Video"})
                </Button>
              )}

              <Button
                variant={isCompleted ? "secondary" : "primary"}
                onClick={handleToggleComplete}
                loading={togglingComplete}
                className="text-xs"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isCompleted ? "Completed (Mark Incomplete)" : "Mark as Completed"}
              </Button>
            </div>
          </Card>

          {downloadMessage ? (
            <Alert variant="success">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{downloadMessage}</span>
                <Link to="/downloads" className="font-semibold underline underline-offset-4">
                  View Downloads
                </Link>
              </div>
            </Alert>
          ) : null}

          {downloadError ? (
            <Alert variant="error">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{downloadError}</span>
                <Link to="/plans" className="font-semibold underline underline-offset-4">
                  Check Plans
                </Link>
              </div>
            </Alert>
          ) : null}

          {activeLesson.description ? (
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                About this lesson
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {activeLesson.description}
              </p>
            </Card>
          ) : null}

          <CommentSection
            key={`${course._id}-${activeLesson._id}`}
            courseId={course._id}
            lessonId={activeLesson._id}
            title="Lesson Q&A"
            subtitle="Ask questions about this lesson, reply in threads, and translate discussions."
          />
        </div>

        <aside
          className={`min-w-0 self-start rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none sm:p-5 ${
            theaterMode ? "" : "xl:sticky xl:top-22 xl:col-span-4"
          }`}
        >
          <div className="space-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Course Lessons
              </h2>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {progress?.completionPercentage ?? 0}% complete
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${progress?.completionPercentage ?? 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {progress?.completedLessonsCount ?? 0} of {lessons.length} lessons completed
            </p>
          </div>

          <ul className="mt-3 space-y-1.5">
            {lessons.map((lesson) => {
              const isCurrent = lesson._id === activeLesson._id;
              const lessonDone = Boolean(lesson.progress?.completed);

              return (
                <li key={lesson._id}>
                  <button
                    type="button"
                    onClick={() => goToLesson(lesson._id)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition ${
                      isCurrent
                        ? "border-indigo-400 bg-indigo-50 text-slate-900 dark:border-indigo-500/60 dark:bg-indigo-500/15 dark:text-white"
                        : "border-transparent bg-slate-50 text-slate-700 hover:border-slate-200 hover:bg-slate-100 dark:bg-slate-950/40 dark:text-slate-300 dark:hover:border-slate-800 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {lessonDone ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : isCurrent ? (
                        <Play className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      ) : (
                        <Circle className="h-4 w-4 text-slate-400 dark:text-slate-600" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block text-xs font-medium leading-snug">
                        {lesson.order}. {lesson.title}
                      </span>
                      <span className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <Clock className="h-3 w-3" />
                        {formatDuration(lesson.durationSeconds)}
                        {lesson.progress?.lastPositionSeconds > 0 && !lessonDone
                          ? ` · ${formatDuration(lesson.progress.lastPositionSeconds)} watched`
                          : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </section>
  );
}
