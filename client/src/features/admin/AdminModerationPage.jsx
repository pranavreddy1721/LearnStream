import axios from "axios";
import { CheckCircle2, Eye, EyeOff, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { applyModerationAction, fetchModerationQueue } from "@/features/comments/comments.api";
import { extractApiError } from "@/services/api";

export function AdminModerationPage() {
  const [items, setItems] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [reportStatus, setReportStatus] = useState("pending");
  const [commentStatus, setCommentStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [reasonsById, setReasonsById] = useState({});

  const applyQueuePayload = useCallback((payload) => {
    setItems(payload.data?.items || []);
    setRecentLogs(payload.data?.recentLogs || []);
  }, []);

  const refreshQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await fetchModerationQueue({ reportStatus, commentStatus });
      applyQueuePayload(payload);
    } catch (err) {
      setError(extractApiError(err, "Unable to load moderation queue.").message);
    } finally {
      setLoading(false);
    }
  }, [reportStatus, commentStatus, applyQueuePayload]);

  useEffect(() => {
    const controller = new AbortController();

    fetchModerationQueue({ reportStatus, commentStatus }, controller.signal)
      .then((payload) => {
        applyQueuePayload(payload);
        setError("");
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setError(extractApiError(err, "Unable to load moderation queue.").message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [reportStatus, commentStatus, applyQueuePayload]);

  async function handleAction(commentId, action) {
    setBusyId(commentId);
    setError("");
    setNotice("");

    try {
      const reason = (reasonsById[commentId] || "").trim();
      await applyModerationAction(commentId, { action, reason });
      setNotice(`Applied moderation action "${action}" cleanly.`);
      setConfirmDeleteId("");
      await refreshQueue();
    } catch (err) {
      setError(extractApiError(err, "Unable to apply moderation action.").message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Comment Moderation Dashboard"
        icon={ShieldAlert}
        description="Review reported course and lesson comments, hide/restore or delete abusive content, and audit moderation history."
        actions={
          <>
            <select
              aria-label="Filter by report status"
              value={reportStatus}
              onChange={(event) => {
                setLoading(true);
                setReportStatus(event.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="pending">Pending Reports</option>
              <option value="reviewed">Reviewed Reports</option>
              <option value="dismissed">Dismissed Reports</option>
              <option value="all">All Reports</option>
            </select>

            <select
              aria-label="Filter by comment status"
              value={commentStatus}
              onChange={(event) => {
                setLoading(true);
                setCommentStatus(event.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">All Comment States</option>
              <option value="active">Active Only</option>
              <option value="hidden">Hidden Only</option>
              <option value="deleted">Deleted Only</option>
            </select>
          </>
        }
      />

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card>
        <CardHeader icon={ShieldAlert} title={`Reported Comments (${items.length})`} />
        <CardBody>
          {loading ? (
            <div className="flex min-h-[160px] items-center justify-center">
              <Spinner label="Loading moderation queue..." />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Moderation queue is clear"
              description="No reported comments match the selected report or comment status filters."
            />
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.author?.name}
                      </span>
                      <Badge
                        variant={
                          item.status === "active"
                            ? "success"
                            : item.status === "hidden"
                              ? "warning"
                              : "danger"
                        }
                        size="sm"
                        className="capitalize"
                      >
                        {item.status}
                      </Badge>
                      <Badge variant="danger" size="sm">
                        {item.reportsCount} report(s)
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.courseSlug ? (
                        <Link
                          to={`/courses/${item.courseSlug}`}
                          className="font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                        >
                          {item.courseTitle}
                        </Link>
                      ) : (
                        item.courseTitle
                      )}
                      {item.lessonTitle ? ` · ${item.lessonTitle}` : ""}
                    </div>
                  </div>

                  <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                    {item.content}
                  </p>

                  {item.reports.length > 0 ? (
                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <p className="font-medium text-slate-700 dark:text-slate-300">Reports:</p>
                      {item.reports.map((rep) => (
                        <div key={rep.id} className="flex flex-wrap items-center gap-2">
                          <Badge variant="warning" size="sm" className="capitalize">
                            {rep.reason.replace("_", " ")}
                          </Badge>
                          <span>by {rep.reporterName}</span>
                          {rep.details ? <span>— &ldquo;{rep.details}&rdquo;</span> : null}
                          <span className="capitalize text-slate-500">({rep.status})</span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <input
                      type="text"
                      maxLength={500}
                      value={reasonsById[item.id] || ""}
                      onChange={(event) =>
                        setReasonsById((prev) => ({ ...prev, [item.id]: event.target.value }))
                      }
                      placeholder="Optional moderation note..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 sm:w-auto sm:min-w-[220px] sm:flex-1"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === "active" ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => handleAction(item.id, "hide")}
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide
                        </Button>
                      ) : null}

                      {item.status !== "active" ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => handleAction(item.id, "restore")}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Restore
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => handleAction(item.id, "dismiss_report")}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Dismiss Reports
                      </Button>

                      {item.status !== "deleted" ? (
                        confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400 bg-rose-50 px-2.5 py-1 text-xs dark:border-rose-500/60 dark:bg-rose-950/60">
                            <span className="text-rose-800 dark:text-rose-200">Delete?</span>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleAction(item.id, "delete")}
                              className="rounded bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-500"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId("")}
                              className="text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={busyId === item.id}
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </Button>
                        )
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader icon={CheckCircle2} title={`Moderation History (${recentLogs.length})`} />
        <CardBody>
          {recentLogs.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No moderation history yet"
              description="Moderator decisions will be audited chronologically in this log."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs text-slate-700 dark:text-slate-300">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="pb-3 pr-4">When</th>
                    <th className="pb-3 pr-4">Moderator</th>
                    <th className="pb-3 pr-4">Action</th>
                    <th className="pb-3 pr-4">Status Change</th>
                    <th className="pb-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap py-3 pr-4 text-slate-500 dark:text-slate-400">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">
                        {log.actorName}
                      </td>
                      <td className="py-3 pr-4 capitalize text-indigo-600 dark:text-indigo-300">
                        {log.action.replace("_", " ")}
                      </td>
                      <td className="py-3 pr-4">
                        {log.previousStatus} &rarr; {log.nextStatus}
                      </td>
                      <td className="py-3 text-slate-600 dark:text-slate-300">
                        {log.reason || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
