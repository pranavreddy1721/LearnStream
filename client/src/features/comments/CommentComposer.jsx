import { AtSign, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { searchMentionableUsers } from "./comments.api";

export function CommentComposer({
  initialValue = "",
  placeholder = "Add a comment... Use @name to mention a learner",
  submitLabel = "Post Comment",
  onSubmit,
  onCancel,
  autoFocus = false,
}) {
  const [content, setContent] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionSuggestions, setMentionSuggestions] = useState([]);
  const [mentionOpen, setMentionOpen] = useState(false);

  const textareaRef = useRef(null);

  useEffect(() => {
    if (!mentionQuery) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchMentionableUsers(mentionQuery, controller.signal)
        .then((payload) => {
          const users = payload.data?.users || [];
          setMentionSuggestions(users);
          setMentionOpen(users.length > 0);
        })
        .catch(() => {
          setMentionSuggestions([]);
          setMentionOpen(false);
        });
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [mentionQuery]);

  function detectMentionTrigger(nextText, cursorPos) {
    const beforeCursor = nextText.slice(0, cursorPos ?? nextText.length);
    const match = /(?:^|\s)@([A-Za-z0-9._-]{1,30})$/.exec(beforeCursor);
    if (match) {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery("");
      setMentionSuggestions([]);
      setMentionOpen(false);
    }
  }

  function handleChange(event) {
    const nextValue = event.target.value;
    setContent(nextValue);
    setError("");
    detectMentionTrigger(nextValue, event.target.selectionStart);
  }

  function handleSelectMention(user) {
    const textarea = textareaRef.current;
    const cursorPos = textarea?.selectionStart ?? content.length;
    const beforeCursor = content.slice(0, cursorPos);
    const afterCursor = content.slice(cursorPos);

    const updatedBefore = beforeCursor.replace(/@([A-Za-z0-9._-]{1,30})$/, `@${user.name} `);
    const nextContent = `${updatedBefore}${afterCursor}`;
    setContent(nextContent);
    setMentionQuery("");
    setMentionSuggestions([]);
    setMentionOpen(false);

    window.requestAnimationFrame(() => {
      textarea?.focus();
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) {
      setError("Comment cannot be empty.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await onSubmit(trimmed);
      if (!onCancel) {
        setContent("");
      }
    } catch (err) {
      setError(err?.message || "Unable to submit comment.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="relative">
        <textarea
          ref={textareaRef}
          rows={onCancel ? 2 : 3}
          maxLength={2000}
          autoFocus={autoFocus}
          value={content}
          onChange={handleChange}
          placeholder={placeholder}
          aria-label={submitLabel}
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950/90 dark:text-white dark:placeholder:text-slate-500"
        />

        {mentionOpen && mentionSuggestions.length > 0 ? (
          <div className="absolute left-0 right-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-300 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <p className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Mention learner
            </p>
            {mentionSuggestions.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => handleSelectMention(candidate)}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <AtSign className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  {candidate.name}
                </span>
                <span className="capitalize text-[11px] text-slate-500 dark:text-slate-400">
                  {candidate.role}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">{content.length} / 2000 characters</span>
        <div className="flex items-center gap-2">
          {onCancel ? (
            <Button
              type="button"
              variant="secondary"
              onClick={onCancel}
              className="px-3 py-1.5 text-xs"
            >
              Cancel
            </Button>
          ) : null}
          <Button
            type="submit"
            loading={submitting}
            disabled={!content.trim()}
            className="px-3.5 py-1.5 text-xs"
          >
            <Send className="h-3.5 w-3.5" />
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
