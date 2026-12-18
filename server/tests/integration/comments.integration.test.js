import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_comments";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";
process.env.TRANSLATION_PROVIDER = "none";
process.env.GEO_HEADER_PROVIDER = "vercel";

const { createApp } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { USER_ROLES } = await import("../../src/constants/roles.js");
const { Comment } = await import("../../src/models/comment.model.js");
const { CommentReaction } = await import("../../src/models/commentReaction.model.js");
const { CommentReport } = await import("../../src/models/commentReport.model.js");
const { Course } = await import("../../src/models/course.model.js");
const { Lesson } = await import("../../src/models/lesson.model.js");
const { ModerationLog } = await import("../../src/models/moderationLog.model.js");
const { OtpToken } = await import("../../src/models/otpToken.model.js");
const { User } = await import("../../src/models/user.model.js");
const { seedSampleCourses } = await import("../../src/modules/courses/course.seed.js");

function extractOtpFromMail(mail) {
  const match = /\b(\d{6})\b/.exec(mail.text);
  assert.ok(match);
  return match[1];
}

async function clearCommentCollections() {
  await Promise.all([
    Comment.deleteMany({}),
    CommentReaction.deleteMany({}),
    CommentReport.deleteMany({}),
    ModerationLog.deleteMany({}),
    Course.deleteMany({}),
    Lesson.deleteMany({}),
    User.deleteMany({}),
    OtpToken.deleteMany({}),
  ]);
}

before(async () => {
  const connected = await connectDB();
  assert.equal(connected, true, "Test MongoDB must be reachable");
  await Promise.all([
    Comment.syncIndexes(),
    CommentReaction.syncIndexes(),
    CommentReport.syncIndexes(),
    ModerationLog.syncIndexes(),
    Course.syncIndexes(),
    Lesson.syncIndexes(),
    User.syncIndexes(),
  ]);
});

after(async () => {
  await clearCommentCollections();
  await disconnectDB();
});

describe("Module 7: Multilingual Comments & Moderation API", () => {
  let server;
  let baseUrl;
  let translationCalls = 0;
  let shouldFailTranslation = false;
  const sentEmails = [];

  before(async () => {
    const app = createApp({
      authLimiters: {
        register: { limit: 100 },
        login: { limit: 100 },
        refresh: { limit: 100 },
        otp: { limit: 100 },
      },
      commentLimiters: {
        write: { limit: 100 },
        reaction: { limit: 100 },
        translation: { limit: 100 },
      },
      commentSpamConfig: {
        burstWindowMs: 60_000,
        burstMaxCount: 4,
        duplicateWindowMs: 10 * 60_000,
      },
      translationProvider: {
        name: "test-provider",
        isConfigured: () => true,
        async translate({ text, targetLanguage }) {
          translationCalls += 1;
          if (shouldFailTranslation) {
            throw new Error("Simulated upstream failure");
          }
          return {
            translatedText: `[${targetLanguage}] ${text}`,
            provider: "test-provider",
          };
        },
      },
      mailSender: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `comment-mail-${sentEmails.length}` };
      },
    });

    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(async () => {
    sentEmails.length = 0;
    translationCalls = 0;
    shouldFailTranslation = false;
    await clearCommentCollections();
    await seedSampleCourses();
  });

  async function createUser({ name, email, role = USER_ROLES.LEARNER, verified = true }) {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password: "Password123" }),
    });
    const regJson = await regRes.json();
    assert.equal(regRes.status, 201);

    if (verified) {
      const otp = extractOtpFromMail(sentEmails[sentEmails.length - 1]);
      const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });
      assert.equal(verifyRes.status, 200);
    }

    if (role !== USER_ROLES.LEARNER) {
      await User.updateOne({ _id: regJson.data.user._id }, { $set: { role } });
    }

    return {
      user: { ...regJson.data.user, id: regJson.data.user._id },
      accessToken: regJson.data.accessToken,
    };
  }

  it("supports creating, editing, deleting, replies, mentions, deleted-parent tombstones, and ownership guards", async () => {
    const alice = await createUser({ name: "Alice Chen", email: "alice-c@example.com" });
    const bob = await createUser({ name: "Bob Kumar", email: "bob-c@example.com" });
    const charlie = await createUser({ name: "Charlie Diaz", email: "charlie-c@example.com" });
    const unverified = await createUser({
      name: "Unverified Guest",
      email: "unver-c@example.com",
      verified: false,
    });

    const { data: detail } = await (
      await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`)
    ).json();
    const courseId = detail.course._id;
    const lessonId = detail.lessons[0]._id;

    // Unverified blocked from posting
    const unverPostRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${unverified.accessToken}`,
      },
      body: JSON.stringify({ content: "Cannot post unverified" }),
    });
    assert.equal(unverPostRes.status, 403);

    // Alice posts course comment with optional proxy geo header location
    const c1Res = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice.accessToken}`,
        "x-vercel-ip-city": "Bengaluru",
        "x-vercel-ip-country": "IN",
      },
      body: JSON.stringify({ content: "Great overview! Thanks @Bob Kumar for sharing." }),
    });
    const c1Body = await c1Res.json();
    assert.equal(c1Res.status, 201);
    assert.equal(c1Body.data.comment.location, "Bengaluru, IN");
    assert.equal(c1Body.data.comment.mentions.length, 1);
    assert.equal(c1Body.data.comment.mentions[0].userId, bob.user.id);

    const rootCommentId = c1Body.data.comment.id;

    // Bob cannot edit or delete Alice's comment
    const bobEditRes = await fetch(`${baseUrl}/api/v1/comments/${rootCommentId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ content: "Hijacked edit" }),
    });
    assert.equal(bobEditRes.status, 403);

    const bobDeleteRes = await fetch(`${baseUrl}/api/v1/comments/${rootCommentId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${bob.accessToken}` },
    });
    assert.equal(bobDeleteRes.status, 403);

    // Alice edits her own comment -> isEdited becomes true
    const editRes = await fetch(`${baseUrl}/api/v1/comments/${rootCommentId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ content: "Updated overview for @Bob Kumar" }),
    });
    const editBody = await editRes.json();
    assert.equal(editRes.status, 200);
    assert.equal(editBody.data.comment.isEdited, true);
    assert.ok(editBody.data.comment.editedAt);

    // Bob replies to Alice's root comment; Charlie posts a lesson-level comment
    const replyRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({
        parentCommentId: rootCommentId,
        content: "Glad it helped @Alice Chen!",
      }),
    });
    assert.equal(replyRes.status, 201);

    const lessonCommentRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${charlie.accessToken}`,
        lessonId,
      },
      body: JSON.stringify({ lessonId, content: "Lesson 1 audio is crisp." }),
    });
    assert.equal(lessonCommentRes.status, 201);

    // Deleting Charlie's user account should not crash comment listing
    await User.deleteOne({ _id: charlie.user.id });

    const lessonListRes = await fetch(
      `${baseUrl}/api/v1/comments/courses/${courseId}?lessonId=${lessonId}`
    );
    const lessonListBody = await lessonListRes.json();
    assert.equal(lessonListRes.status, 200);
    assert.equal(lessonListBody.data.totalCount, 1);
    assert.equal(lessonListBody.data.comments[0].author.name, "Former Learner");

    // Alice deletes her root comment that has Bob's active reply -> tombstone placeholder preserves thread
    const deleteRootRes = await fetch(`${baseUrl}/api/v1/comments/${rootCommentId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    assert.equal(deleteRootRes.status, 200);

    const courseListRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`);
    const courseListBody = await courseListRes.json();
    assert.equal(courseListRes.status, 200);
    assert.equal(courseListBody.data.comments.length, 1);
    assert.equal(courseListBody.data.comments[0].isDeletedPlaceholder, true);
    assert.equal(courseListBody.data.comments[0].content, "[This comment was deleted]");
    assert.equal(courseListBody.data.comments[0].replies.length, 1);
  });

  it("prevents duplicate concurrent reactions, sorts accurately, and caches translations cleanly", async () => {
    const alice = await createUser({ name: "Alice Sort", email: "alice-s@example.com" });
    const bob = await createUser({ name: "Bob React", email: "bob-s@example.com" });

    const { data: detail } = await (
      await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`)
    ).json();
    const courseId = detail.course._id;

    const createOne = async (content) => {
      const res = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${alice.accessToken}`,
        },
        body: JSON.stringify({ content }),
      });
      return (await res.json()).data.comment;
    };

    const first = await createOne("First comment to check sorting");
    const second = await createOne("Second comment with more likes");

    // Duplicate concurrent likes by Bob on `second` only count once
    await Promise.all([
      fetch(`${baseUrl}/api/v1/comments/${second.id}/reaction`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bob.accessToken}`,
        },
        body: JSON.stringify({ type: "like" }),
      }),
      fetch(`${baseUrl}/api/v1/comments/${second.id}/reaction`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bob.accessToken}`,
        },
        body: JSON.stringify({ type: "like" }),
      }),
    ]);

    const afterLikesRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}?sort=most_liked`, {
      headers: { Authorization: `Bearer ${bob.accessToken}` },
    });
    const afterLikesBody = await afterLikesRes.json();
    assert.equal(afterLikesBody.data.comments[0].id, second.id);
    assert.equal(afterLikesBody.data.comments[0].likesCount, 1);
    assert.equal(afterLikesBody.data.comments[0].myReaction, "like");

    // Switching like -> dislike updates counts atomically
    const switchRes = await fetch(`${baseUrl}/api/v1/comments/${second.id}/reaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ type: "dislike" }),
    });
    const switchBody = await switchRes.json();
    assert.equal(switchBody.data.likesCount, 0);
    assert.equal(switchBody.data.dislikesCount, 1);
    assert.equal(switchBody.data.myReaction, "dislike");

    // Removing reaction via "none" clears dislike cleanly
    const clearRes = await fetch(`${baseUrl}/api/v1/comments/${second.id}/reaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ type: "none" }),
    });
    const clearBody = await clearRes.json();
    assert.equal(clearBody.data.dislikesCount, 0);
    assert.equal(clearBody.data.myReaction, null);

    // Re-like `second` so `most_liked` sort remains distinct from `first`
    await fetch(`${baseUrl}/api/v1/comments/${second.id}/reaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ type: "like" }),
    });

    // Oldest sort puts `first` first
    const oldestRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}?sort=oldest`);
    const oldestBody = await oldestRes.json();
    assert.equal(oldestBody.data.comments[0].id, first.id);

    // Preferred language persistence
    const prefRes = await fetch(`${baseUrl}/api/v1/comments/preferences/language`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ preferredLanguage: "es" }),
    });
    const prefBody = await prefRes.json();
    assert.equal(prefRes.status, 200);
    assert.equal(prefBody.data.user.preferredLanguage, "es");

    // Translation + cache reuse
    const t1Res = await fetch(`${baseUrl}/api/v1/comments/${first.id}/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ targetLanguage: "es" }),
    });
    const t1Body = await t1Res.json();
    assert.equal(t1Res.status, 200);
    assert.equal(t1Body.data.translation.cached, false);
    assert.equal(t1Body.data.translation.translatedText, "[es] First comment to check sorting");

    const t2Res = await fetch(`${baseUrl}/api/v1/comments/${first.id}/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ targetLanguage: "es" }),
    });
    const t2Body = await t2Res.json();
    assert.equal(t2Res.status, 200);
    assert.equal(t2Body.data.translation.cached, true);
    assert.equal(translationCalls, 1);

    // Unsupported language rejected
    const badLangRes = await fetch(`${baseUrl}/api/v1/comments/${first.id}/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ targetLanguage: "zz" }),
    });
    assert.equal(badLangRes.status, 400);

    // Translation failure handled cleanly
    shouldFailTranslation = true;
    const failTransRes = await fetch(`${baseUrl}/api/v1/comments/${first.id}/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({ targetLanguage: "fr" }),
    });
    assert.equal(failTransRes.status, 500);
  });

  it("enforces profanity, spam, duplicate, burst, reporting, and admin moderation workflows", async () => {
    const learner = await createUser({ name: "Learner Spam", email: "spam-l@example.com" });
    const reporter = await createUser({ name: "Reporter User", email: "rep-u@example.com" });
    const admin = await createUser({
      name: "Admin Mod",
      email: "admin-m@example.com",
      role: USER_ROLES.ADMIN,
    });

    const { data: detail } = await (
      await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`)
    ).json();
    const courseId = detail.course._id;

    // Profanity blocked
    const profRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${learner.accessToken}`,
      },
      body: JSON.stringify({ content: "This is bullshit feedback" }),
    });
    assert.equal(profRes.status, 400);

    // Excessive links (>2) blocked
    const linkRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${learner.accessToken}`,
      },
      body: JSON.stringify({
        content: "Visit https://a.com https://b.com and https://c.com right now",
      }),
    });
    assert.equal(linkRes.status, 400);

    // Valid comment posted
    const okRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${learner.accessToken}`,
      },
      body: JSON.stringify({ content: "Questionable promo comment https://example.com" }),
    });
    const okBody = await okRes.json();
    assert.equal(okRes.status, 201);
    const commentId = okBody.data.comment.id;

    // Repeated duplicate blocked
    const dupRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${learner.accessToken}`,
      },
      body: JSON.stringify({ content: "  Questionable   promo comment https://example.com  " }),
    });
    assert.equal(dupRes.status, 400);

    // Suspicious burst posting (limit 4 in 60s configured for test) triggers 429 on 5th
    for (let i = 1; i <= 3; i += 1) {
      const r = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${learner.accessToken}`,
        },
        body: JSON.stringify({ content: `Unique message number ${i}` }),
      });
      assert.equal(r.status, 201);
    }
    const burstRes = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${learner.accessToken}`,
      },
      body: JSON.stringify({ content: "Fifth rapid message should fail" }),
    });
    assert.equal(burstRes.status, 429);

    // Reporting & duplicate report prevention & self-report block
    const selfRepRes = await fetch(`${baseUrl}/api/v1/comments/${commentId}/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${learner.accessToken}`,
      },
      body: JSON.stringify({ reason: "spam" }),
    });
    assert.equal(selfRepRes.status, 400);

    const repRes = await fetch(`${baseUrl}/api/v1/comments/${commentId}/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${reporter.accessToken}`,
      },
      body: JSON.stringify({ reason: "spam", details: "Unsolicited external link" }),
    });
    assert.equal(repRes.status, 201);

    const dupRepRes = await fetch(`${baseUrl}/api/v1/comments/${commentId}/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${reporter.accessToken}`,
      },
      body: JSON.stringify({ reason: "spam" }),
    });
    assert.equal(dupRepRes.status, 409);

    // Non-admin blocked from moderation endpoints
    const nonAdminQueue = await fetch(`${baseUrl}/api/v1/comments/admin/moderation`, {
      headers: { Authorization: `Bearer ${reporter.accessToken}` },
    });
    assert.equal(nonAdminQueue.status, 403);

    // Admin reviews queue, hides comment, restores it, and verifies audit log
    const queueRes = await fetch(`${baseUrl}/api/v1/comments/admin/moderation?reportStatus=pending`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    const queueBody = await queueRes.json();
    assert.equal(queueRes.status, 200);
    assert.equal(queueBody.data.items.length, 1);
    assert.equal(queueBody.data.items[0].id, commentId);

    const hideRes = await fetch(`${baseUrl}/api/v1/comments/admin/moderation/${commentId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({ action: "hide", reason: "Confirmed promo link" }),
    });
    assert.equal(hideRes.status, 200);

    const afterHideList = await (
      await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`)
    ).json();
    assert.equal(
      afterHideList.data.comments.some((c) => c.id === commentId),
      false
    );

    const restoreRes = await fetch(`${baseUrl}/api/v1/comments/admin/moderation/${commentId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${admin.accessToken}`,
      },
      body: JSON.stringify({ action: "restore", reason: "False positive review" }),
    });
    assert.equal(restoreRes.status, 200);

    const afterRestoreList = await (
      await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`)
    ).json();
    assert.equal(
      afterRestoreList.data.comments.some((c) => c.id === commentId),
      true
    );

    const historyRes = await fetch(`${baseUrl}/api/v1/comments/admin/moderation?reportStatus=all`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    const historyBody = await historyRes.json();
    assert.equal(historyBody.data.recentLogs.length, 2);
  });
});

describe("Unconfigured Translation & Comment HTTP Rate Limiting", () => {
  let server;
  let baseUrl;
  const sentEmails = [];

  before(async () => {
    const app = createApp({
      authLimiters: { register: { limit: 50 }, otp: { limit: 50 } },
      commentLimiters: { write: { windowMs: 60_000, limit: 2 } },
      mailSender: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `unconf-${sentEmails.length}` };
      },
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("honestly reports 503 when no translation provider is configured and enforces HTTP 429 rate limit", async () => {
    await clearCommentCollections();
    await seedSampleCourses();

    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Unconf User",
        email: "unconf-trans@example.com",
        password: "Password123",
      }),
    });
    const regJson = await regRes.json();
    const otp = extractOtpFromMail(sentEmails[sentEmails.length - 1]);
    await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "unconf-trans@example.com", otp }),
    });

    const langBody = await (await fetch(`${baseUrl}/api/v1/comments/languages`)).json();
    assert.equal(langBody.data.providerConfigured, false);
    assert.equal(langBody.data.providerName, "none");

    const { data: detail } = await (
      await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`)
    ).json();
    const courseId = detail.course._id;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${regJson.data.accessToken}`,
    };

    const r1 = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content: "Comment one" }),
    });
    assert.equal(r1.status, 201);
    const cId = (await r1.json()).data.comment.id;

    // Real 503 instead of fake translation
    const transRes = await fetch(`${baseUrl}/api/v1/comments/${cId}/translate`, {
      method: "POST",
      headers,
      body: JSON.stringify({ targetLanguage: "es" }),
    });
    assert.equal(transRes.status, 503);

    const r2 = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content: "Comment two" }),
    });
    assert.equal(r2.status, 201);

    const r3 = await fetch(`${baseUrl}/api/v1/comments/courses/${courseId}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ content: "Comment three hits 429" }),
    });
    assert.equal(r3.status, 429);
  });
});
