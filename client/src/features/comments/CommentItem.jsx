import {
  Check,
  Edit3,
  Flag,
  Languages,
  MapPin,
  MessageSquare,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { CommentComposer } from "./CommentComposer";
import { DEFAULT_REPORT_REASONS } from "./comments.api";

function getInitials(name) {
  return String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function renderContentWithMentions(text, mentions = []) {
  if (!text) return null;
  if (!mentions.length) {
    return text;
  }

  const mentionNames = mentions
    .map((m) => m.name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  if (mentionNames.length === 0) {
    return text;
  }

  const regex = new RegExp(`(@(?:${mentionNames.join("|")}))`, "gi");
  const parts = String(text).split(regex);

  return parts.map((part, index) => {
    if (part.startsWith("@") && regex.test(part)) {
      regex.lastIndex = 0;
      return (
        <span
          key={`${part}-${index}`}
          className="rounded bg-indigo-100 px-1 py-0.5 font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
        >
          {part}
        </span>
      );
    }
    regex.lastIndex = 0;
    return part;
  });
}

export function CommentItem({
  comment,
  currentUser,
  preferredLanguage,
  languages = [],
  onReply,
  onEdit,
  onDelete,
  onReact,
  onTranslate,
  onReport,
  isReply = false,
}) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("spam");
  const [reportDetails, setReportDetails] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportedSuccess, setReportedSuccess] = useState(false);

  const [translating, setTranslating] = useState(false);
  const [showTranslated, setShowTranslated] = useState(false);
  const [actionError, setActionError] = useState("");

  const selfUserId = currentUser?._id || currentUser?.id || "";
  const isVerifiedUser = Boolean(currentUser?.isEmailVerified);
  const isOwner = Boolean(selfUserId && comment.author?.id === selfUserId);
  const isAdmin = currentUser?.role === "admin";

  const activeTranslation = (comment.translations || []).find(
    (entry) => entry.language === preferredLanguage
  );
  const languageLabel =
    languages.find((lang) => lang.code === preferredLanguage)?.label || preferredLanguage;

  async function handleReaction(type) {
    if (!isVerifiedUser) return;
    setActionError("");
    const nextType = comment.myReaction === type ? "none" : type;
    try {
      await onReact(comment.id, nextType);
    } catch (err) {
      setActionError(err?.message || "Unable to update reaction.");
    }
  }

  async function handleTranslateToggle() {
    if (!isVerifiedUser) return;
    setActionError("");

    if (showTranslated) {
      setShowTranslated(false);
      return;
    }

    if (activeTranslation) {
      setShowTranslated(true);
      return;
    }

    setTranslating(true);
    try {
      await onTranslate(comment.id, preferredLanguage);
      setShowTranslated(true);
    } catch (err) {
      setActionError(err?.message || "Translation unavailable.");
    } finally {
      setTranslating(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    setActionError("");
    try {
      await onDelete(comment.id);
    } catch (err) {
      setActionError(err?.message || "Unable to delete comment.");
      setDeleting(false);
    }
  }

  async function handleReportSubmit(event) {
    event.preventDefault();
    setReporting(true);
    setActionError("");
    try {
      await onReport(comment.id, { reason: reportReason, details: reportDetails.trim() });
      setReportedSuccess(true);
      setReportOpen(false);
      setReportDetails("");
    } catch (err) {
      setActionError(err?.message || "Unable to submit report.");
    } finally {
      setReporting(false);
    }
  }

  if (comment.isDeletedPlaceholder) {
    return (
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800/80 dark:bg-slate-950/50">
        <p className="text-xs italic text-slate-500">{comment.content}</p>
        {comment.replies?.length > 0 ? (
          <div className="space-y-3 border-l-2 border-slate-200 pl-3 dark:border-slate-800 sm:pl-4">
            {comment.replies.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                currentUser={currentUser}
                preferredLanguage={preferredLanguage}
                languages={languages}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
                onReact={onReact}
                onTranslate={onTranslate}
                onReport={onReport}
                isReply
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const displayedText =
    showTranslated && activeTranslation ? activeTranslation.translatedText : comment.content;

  return (
    <div
      className={`space-y-3 rounded-xl border p-4 ${
        isReply
          ? "border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-slate-950/60"
          : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {comment.author?.avatarUrl ? (
            <img
              src={comment.author.avatarUrl}
              alt={comment.author.name}
              className="h-8 w-8 rounded-full border border-slate-300 object-cover dark:border-slate-700"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-indigo-300 bg-indigo-50 text-xs font-semibold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200">
              {getInitials(comment.author?.name)}
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {comment.author?.name || "Former Learner"}
              </span>
              {comment.author?.role && comment.author.role !== "learner" ? (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {comment.author.role}
                </span>
              ) : null}
              {comment.location ? (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3 w-3 text-slate-400 dark:text-slate-500" />
                  {comment.location}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{new Date(comment.createdAt).toLocaleString()}</span>
              {comment.isEdited ? <span className="italic text-slate-400 dark:text-slate-500">(edited)</span> : null}
            </div>
          </div>
        </div>

        {(isOwner || isAdmin) && !editing ? (
          <div className="flex items-center gap-1.5">
            {isOwner ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Edit3 className="h-3 w-3" />
                Edit
              </button>
            ) : null}
            {confirmDelete ? (
              <div className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] dark:border-rose-500/50 dark:bg-rose-950/60">
                <span className="text-rose-800 dark:text-rose-200">Delete?</span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="font-semibold text-rose-700 hover:text-rose-900 dark:text-rose-300 dark:hover:text-white"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            )}
          </div>
        ) : null}
      </div>

      {editing ? (
        <CommentComposer
          initialValue={comment.content}
          submitLabel="Save Edit"
          autoFocus
          onCancel={() => setEditing(false)}
          onSubmit={async (nextContent) => {
            await onEdit(comment.id, nextContent);
            setEditing(false);
            setShowTranslated(false);
          }}
        />
      ) : (
        <div className="space-y-1.5">
          {showTranslated && activeTranslation ? (
            <div className="inline-flex items-center gap-2 rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              <span>
                Translated to {languageLabel} ({activeTranslation.provider})
              </span>
              <button
                type="button"
                onClick={() => setShowTranslated(false)}
                className="font-semibold underline underline-offset-2 hover:text-sky-950 dark:hover:text-white"
              >
                View Original
              </button>
            </div>
          ) : null}

          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            {renderContentWithMentions(displayedText, comment.mentions)}
          </p>
        </div>
      )}

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {reportedSuccess ? (
        <p className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5" />
          Report submitted for moderator review.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
        <button
          type="button"
          disabled={!isVerifiedUser}
          onClick={() => handleReaction("like")}
          aria-label="Like comment"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 transition ${
            comment.myReaction === "like"
              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
              : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800"
          } disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <ThumbsUp className="h-3.5 w-3.5" />
          <span>{comment.likesCount || 0}</span>
        </button>

        <button
          type="button"
          disabled={!isVerifiedUser}
          onClick={() => handleReaction("dislike")}
          aria-label="Dislike comment"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 transition ${
            comment.myReaction === "dislike"
              ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200"
              : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800"
          } disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <ThumbsDown className="h-3.5 w-3.5" />
          <span>{comment.dislikesCount || 0}</span>
        </button>

        {isVerifiedUser ? (
          <>
            <button
              type="button"
              onClick={() => setReplyOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Reply
            </button>

            <button
              type="button"
              disabled={translating}
              onClick={handleTranslateToggle}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Languages className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              {translating
                ? "Translating..."
                : showTranslated
                  ? "View Original"
                  : `Translate (${preferredLanguage.toUpperCase()})`}
            </button>

            {!isOwner && !reportedSuccess ? (
              <button
                type="button"
                onClick={() => setReportOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-300"
              >
                <Flag className="h-3.5 w-3.5" />
                Report
              </button>
            ) : null}
          </>
        ) : null}
      </div>

      {reportOpen ? (
        <form
          onSubmit={handleReportSubmit}
          className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs dark:border-amber-500/30 dark:bg-slate-950/80"
        >
          <p className="font-semibold text-amber-800 dark:text-amber-200">
            Report comment to moderators
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
              aria-label="Report reason"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {DEFAULT_REPORT_REASONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={500}
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value)}
              placeholder="Optional details..."
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" loading={reporting} className="px-3 py-1 text-xs">
              Submit Report
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setReportOpen(false)}
              className="px-3 py-1 text-xs"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {replyOpen ? (
        <div className="border-l-2 border-indigo-300 pl-3 pt-1 dark:border-indigo-500/40">
          <CommentComposer
            initialValue={comment.author?.name ? `@${comment.author.name} ` : ""}
            placeholder={`Reply to ${comment.author?.name || "comment"}...`}
            submitLabel="Post Reply"
            autoFocus
            onCancel={() => setReplyOpen(false)}
            onSubmit={async (replyText) => {
              await onReply(comment.id, replyText);
              setReplyOpen(false);
            }}
          />
        </div>
      ) : null}

      {comment.replies?.length > 0 ? (
        <div className="space-y-3 border-l-2 border-slate-200 pl-3 pt-1 dark:border-slate-800 sm:pl-4">
          {comment.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              currentUser={currentUser}
              preferredLanguage={preferredLanguage}
              languages={languages}
              onReply={onReply}
              onEdit={onEdit}
              onDelete={onDelete}
              onReact={onReact}
              onTranslate={onTranslate}
              onReport={onReport}
              isReply
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
