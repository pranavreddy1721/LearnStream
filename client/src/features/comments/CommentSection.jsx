import axios from "axios";
import { Globe, MessageSquare } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/features/auth/useAuth";
import { extractApiError } from "@/services/api";
import { CommentComposer } from "./CommentComposer";
import { CommentItem } from "./CommentItem";
import {
  DEFAULT_COMMENT_LANGUAGES,
  createComment,
  deleteComment,
  fetchCommentLanguages,
  fetchComments,
  reactToComment,
  reportCommentRequest,
  savePreferredLanguage,
  translateCommentRequest,
  updateComment,
} from "./comments.api";

function updateCommentTree(list, targetId, updater) {
  return list.map((item) => {
    const updatedItem = item.id === targetId ? updater(item) : item;
    if (updatedItem.replies?.length) {
      return {
        ...updatedItem,
        replies: updateCommentTree(updatedItem.replies, targetId, updater),
      };
    }
    return updatedItem;
  });
}

function throwApiError(err, fallback) {
  throw new Error(extractApiError(err, fallback).message, { cause: err });
}

export function CommentSection({
  courseId,
  lessonId = null,
  title = "Discussion",
  subtitle = "Ask questions, reply to peers, and translate comments into your preferred language.",
}) {
  const { user, setUser, isAuthenticated } = useAuth();

  const [comments, setComments] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const [languages, setLanguages] = useState(DEFAULT_COMMENT_LANGUAGES);
  const [providerInfo, setProviderInfo] = useState({
    providerConfigured: false,
    providerName: "none",
  });
  const [preferredLanguage, setPreferredLanguage] = useState(
    () => user?.preferredLanguage || "en"
  );
  const [languageNotice, setLanguageNotice] = useState("");

  const loadComments = useCallback(
    async ({ nextPage = 1, append = false, signal } = {}) => {
      if (!courseId) return;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const params = { sort, page: nextPage, limit: 10 };
        if (lessonId) {
          params.lessonId = lessonId;
        }
        const payload = await fetchComments(courseId, params, signal);
        const data = payload.data || {};
        const incoming = data.comments || [];

        setComments((prev) => (append ? [...prev, ...incoming] : incoming));
        setTotalCount(data.totalCount ?? 0);
        setPage(nextPage);
        setHasMore(Boolean(data.pagination?.hasMore));
        if (data.translation) {
          setProviderInfo(data.translation);
        }
      } catch (err) {
        if (!axios.isCancel(err)) {
          setError(extractApiError(err, "Unable to load comments.").message);
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [courseId, lessonId, sort]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchCommentLanguages(controller.signal)
      .then((payload) => {
        if (Array.isArray(payload.data?.languages)) {
          setLanguages(payload.data.languages);
        }
        setProviderInfo({
          providerConfigured: Boolean(payload.data?.providerConfigured),
          providerName: payload.data?.providerName || "none",
        });
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!courseId) {
      return undefined;
    }

    const controller = new AbortController();
    const params = { sort, page: 1, limit: 10 };
    if (lessonId) {
      params.lessonId = lessonId;
    }

    fetchComments(courseId, params, controller.signal)
      .then((payload) => {
        const data = payload.data || {};
        setComments(data.comments || []);
        setTotalCount(data.totalCount ?? 0);
        setPage(1);
        setHasMore(Boolean(data.pagination?.hasMore));
        if (data.translation) {
          setProviderInfo(data.translation);
        }
        setError("");
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setError(extractApiError(err, "Unable to load comments.").message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [courseId, lessonId, sort]);

  async function handleLanguageChange(event) {
    const nextLang = event.target.value;
    setPreferredLanguage(nextLang);
    setLanguageNotice("");

    if (user?.isEmailVerified) {
      try {
        const payload = await savePreferredLanguage(nextLang);
        if (payload.data?.user) {
          setUser(payload.data.user);
        }
        setLanguageNotice("Preferred language saved.");
      } catch (err) {
        setLanguageNotice(extractApiError(err, "Could not save language preference.").message);
      }
    }
  }

  async function handleCreateRootComment(content) {
    try {
      await createComment(courseId, {
        lessonId: lessonId || null,
        content,
      });
      await loadComments({ nextPage: 1, append: false });
    } catch (err) {
      throwApiError(err, "Unable to post comment.");
    }
  }

  async function handleReply(parentCommentId, content) {
    try {
      await createComment(courseId, {
        lessonId: lessonId || null,
        parentCommentId,
        content,
      });
      await loadComments({ nextPage: 1, append: false });
    } catch (err) {
      throwApiError(err, "Unable to post reply.");
    }
  }

  async function handleEdit(commentId, content) {
    try {
      const payload = await updateComment(commentId, content);
      const updated = payload.data?.comment;
      if (updated) {
        setComments((prev) =>
          updateCommentTree(prev, commentId, (item) => ({
            ...item,
            content: updated.content,
            mentions: updated.mentions,
            isEdited: updated.isEdited,
            editedAt: updated.editedAt,
            translations: updated.translations || [],
          }))
        );
      }
    } catch (err) {
      throwApiError(err, "Unable to update comment.");
    }
  }

  async function handleDelete(commentId) {
    try {
      await deleteComment(commentId);
      await loadComments({ nextPage: 1, append: false });
    } catch (err) {
      throwApiError(err, "Unable to delete comment.");
    }
  }

  async function handleReact(commentId, type) {
    try {
      const payload = await reactToComment(commentId, type);
      const result = payload.data;
      setComments((prev) =>
        updateCommentTree(prev, commentId, (item) => ({
          ...item,
          likesCount: result.likesCount,
          dislikesCount: result.dislikesCount,
          myReaction: result.myReaction,
        }))
      );
    } catch (err) {
      throwApiError(err, "Unable to update reaction.");
    }
  }

  async function handleTranslate(commentId, targetLanguage) {
    try {
      const payload = await translateCommentRequest(commentId, targetLanguage);
      const trans = payload.data?.translation;
      if (trans) {
        setComments((prev) =>
          updateCommentTree(prev, commentId, (item) => {
            const others = (item.translations || []).filter(
              (entry) => entry.language !== trans.targetLanguage
            );
            return {
              ...item,
              translations: [
                ...others,
                {
                  language: trans.targetLanguage,
                  translatedText: trans.translatedText,
                  provider: trans.provider,
                  translatedAt: trans.translatedAt,
                },
              ],
            };
          })
        );
      }
    } catch (err) {
      throwApiError(err, "Translation unavailable.");
    }
  }

  async function handleReport(commentId, payload) {
    try {
      await reportCommentRequest(commentId, payload);
    } catch (err) {
      throwApiError(err, "Unable to submit report.");
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {title} ({totalCount})
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
            <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <select
              aria-label="Preferred translation language"
              value={preferredLanguage}
              onChange={handleLanguageChange}
              className="bg-transparent text-xs text-slate-900 focus:outline-none dark:text-white"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900">
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <select
            aria-label="Sort comments"
            value={sort}
            onChange={(event) => {
              setLoading(true);
              setSort(event.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="most_liked">Most Liked</option>
          </select>
        </div>
      </div>

      {languageNotice ? <Alert variant="info">{languageNotice}</Alert> : null}

      {!providerInfo.providerConfigured ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          External translation provider is currently set to{" "}
          <code className="text-slate-800 dark:text-slate-200">none</code>. Clicking Translate
          will display the server configuration notice rather than fabricated text.
        </p>
      ) : null}

      {isAuthenticated && user?.isEmailVerified ? (
        <CommentComposer onSubmit={handleCreateRootComment} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
          <span>
            {isAuthenticated
              ? "Verify your email address to post, reply, react, or translate comments."
              : "Sign in with a verified LearnStream account to join the discussion."}
          </span>
          <Link
            to={isAuthenticated ? "/verify-email" : "/login"}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
          >
            {isAuthenticated ? "Verify Email" : "Sign In"}
          </Link>
        </div>
      )}

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-600 dark:text-slate-400">
          <Spinner />
          <span>Loading comments...</span>
        </div>
      ) : comments.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600 dark:text-slate-400">
          No comments yet. Be the first to start the discussion!
        </p>
      ) : (
        <div className="space-y-4">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              currentUser={user}
              preferredLanguage={preferredLanguage}
              languages={languages}
              onReply={handleReply}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onReact={handleReact}
              onTranslate={handleTranslate}
              onReport={handleReport}
            />
          ))}

          {hasMore ? (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="secondary"
                loading={loadingMore}
                onClick={() => loadComments({ nextPage: page + 1, append: true })}
              >
                Load More Comments
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
