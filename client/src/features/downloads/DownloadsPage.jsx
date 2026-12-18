import axios from "axios";
import { Download, HardDriveDownload, RefreshCw, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { extractApiError } from "@/services/api";
import { fetchDownloadHistory, performLessonDownload } from "./downloads.api";

const STATUS_VARIANTS = {
  completed: "success",
  in_progress: "primary",
  pending: "primary",
  interrupted: "warning",
  failed: "danger",
};

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatFileSize(bytes = 0) {
  if (!bytes) return "—";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadsPage() {
  const [records, setRecords] = useState([]);
  const [quota, setQuota] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [retryingLessonId, setRetryingLessonId] = useState(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    fetchDownloadHistory(25, controller.signal)
      .then((payload) => {
        setRecords(payload.data?.records || []);
        setQuota(payload.data?.quota || null);
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) return;
        setError(extractApiError(err, "Unable to load download history").message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [refreshTick]);

  function handleRefresh() {
    setLoading(true);
    setError("");
    setFeedback("");
    setRefreshTick((tick) => tick + 1);
  }

  async function handleRetryDownload(record) {
    const lessonId = record.lesson?._id || record.lessonId;
    if (!lessonId) return;

    setError("");
    setFeedback("");
    setRetryingLessonId(lessonId);

    try {
      const result = await performLessonDownload(lessonId);
      setFeedback(`Downloaded ${result.fileName} successfully.`);
      setRefreshTick((tick) => tick + 1);
    } catch (err) {
      setError(extractApiError(err, "Retry download failed").message);
      setRefreshTick((tick) => tick + 1);
    } finally {
      setRetryingLessonId(null);
    }
  }

  const dailyLimit = quota?.dailyLimit ?? 1;
  const usedToday = quota?.usedToday ?? 0;
  const quotaPercent = dailyLimit > 0 ? Math.min(100, Math.round((usedToday / dailyLimit) * 100)) : 0;
  const monthlyLimit = quota?.monthlyLimit ?? dailyLimit * 30;
  const usedThisMonth = quota?.usedThisMonth ?? 0;
  const monthlyQuotaPercent =
    monthlyLimit > 0 ? Math.min(100, Math.round((usedThisMonth / monthlyLimit) * 100)) : 0;

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Offline Access"
        title="Controlled Downloads"
        icon={HardDriveDownload}
        description="Track daily subscription download limits and review or retry lesson video downloads."
        actions={
          <>
            <Link
              to="/courses"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Browse Courses
            </Link>
            <Button variant="secondary" onClick={handleRefresh} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {error ? <Alert variant="error">{error}</Alert> : null}
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}

      {loading ? (
        <Card className="flex min-h-[220px] items-center justify-center">
          <Spinner label="Loading download quota and history..." />
        </Card>
      ) : (
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Daily Quota ({quota?.planName || "Free"} Plan)
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white">
                  {quota?.remainingToday ?? 0} of {dailyLimit} downloads remaining today
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  UTC Day: {quota?.dayKey} &middot; Resets at 00:00 UTC (
                  {formatDateTime(quota?.resetsAt)})
                </p>
              </div>

              {quota?.planCode === "free" || quota?.remainingToday === 0 ? (
                <Link
                  to="/plans"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
                >
                  Upgrade for Higher Daily Quota
                </Link>
              ) : null}
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      quota?.remainingToday === 0 ? "bg-amber-500" : "bg-indigo-600 dark:bg-indigo-500"
                    }`}
                    style={{ width: `${quotaPercent}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily: {usedToday} of {dailyLimit} used today
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      quota?.remainingThisMonth === 0
                        ? "bg-amber-500"
                        : "bg-emerald-600 dark:bg-emerald-500"
                    }`}
                    style={{ width: `${monthlyQuotaPercent}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Monthly ({quota?.monthKey || "UTC"}): {usedThisMonth} of {monthlyLimit} used (
                  {quota?.remainingThisMonth ?? Math.max(0, monthlyLimit - usedThisMonth)} left)
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader icon={Download} title={`Download History (${records.length})`} />
            <CardBody>
              {records.length === 0 ? (
                <EmptyState
                  icon={Download}
                  title="No downloads recorded yet"
                  description="Open any accessible course lesson to download videos within your daily plan quota."
                  action={
                    <Link
                      to="/courses"
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      Explore Courses
                    </Link>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="pb-3 pr-4">Date</th>
                        <th className="pb-3 pr-4">Lesson &amp; Course</th>
                        <th className="pb-3 pr-4">Plan</th>
                        <th className="pb-3 pr-4">Size</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 text-xs text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                      {records.map((record) => {
                        const canRetry =
                          record.status === "interrupted" || record.status === "failed";
                        const lessonId = record.lesson?._id || record.lessonId;

                        return (
                          <tr key={record._id}>
                            <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">
                              {formatDateTime(record.completedAt || record.createdAt)}
                            </td>
                            <td className="py-3 pr-4">
                              {record.course?.slug && lessonId ? (
                                <Link
                                  to={`/courses/${record.course.slug}/learn/${lessonId}`}
                                  className="font-medium text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                                >
                                  {record.lesson?.title || record.fileName}
                                </Link>
                              ) : (
                                <span className="font-medium text-slate-900 dark:text-white">
                                  {record.fileName}
                                </span>
                              )}
                              <span className="block text-slate-500 dark:text-slate-400">
                                {record.course?.title || "Course"}
                                {record.retryCount > 0 ? ` · ${record.retryCount} retry` : ""}
                              </span>
                              {record.failureReason ? (
                                <span className="block text-rose-600 dark:text-rose-300">
                                  {record.failureReason}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-3 pr-4 capitalize text-slate-800 dark:text-slate-200">
                              {record.planCode}
                            </td>
                            <td className="py-3 pr-4 tabular-nums text-slate-500 dark:text-slate-400">
                              {formatFileSize(record.fileSizeBytes)}
                            </td>
                            <td className="py-3 pr-4">
                              <Badge
                                variant={STATUS_VARIANTS[record.status] || "neutral"}
                                size="sm"
                                className="capitalize"
                              >
                                {record.status.replace("_", " ")}
                              </Badge>
                            </td>
                            <td className="py-3">
                              {canRetry ? (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => handleRetryDownload(record)}
                                  loading={retryingLessonId === lessonId}
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Retry
                                </Button>
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </section>
  );
}
