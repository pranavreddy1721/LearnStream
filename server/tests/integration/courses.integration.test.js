import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_courses";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";

const { createApp } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { Course } = await import("../../src/models/course.model.js");
const { CourseProgress } = await import("../../src/models/courseProgress.model.js");
const { Lesson } = await import("../../src/models/lesson.model.js");
const { OtpToken } = await import("../../src/models/otpToken.model.js");
const { User } = await import("../../src/models/user.model.js");
const { UserSubscription } = await import("../../src/models/userSubscription.model.js");
const { seedSampleCourses } = await import("../../src/modules/courses/course.seed.js");

function extractOtpFromMail(mail) {
  const match = /\b(\d{6})\b/.exec(mail.text);
  assert.ok(match);
  return match[1];
}

async function clearCourseTestCollections() {
  await Promise.all([
    Course.deleteMany({}),
    Lesson.deleteMany({}),
    CourseProgress.deleteMany({}),
    User.deleteMany({}),
    UserSubscription.deleteMany({}),
    OtpToken.deleteMany({}),
  ]);
}

describe("Module 2: Courses, Video Streaming & Progress API", () => {
  let server;
  let baseUrl;
  const sentEmails = [];

  before(async () => {
    const connected = await connectDB();
    assert.equal(connected, true, "Test MongoDB must be reachable");
    await Promise.all([
      Course.syncIndexes(),
      Lesson.syncIndexes(),
      CourseProgress.syncIndexes(),
      User.syncIndexes(),
    ]);

    const app = createApp({
      authLimiters: {
        register: { limit: 50 },
        login: { limit: 50 },
        refresh: { limit: 50 },
        otp: { limit: 50 },
      },
      mailSender: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `course-test-${sentEmails.length}` };
      },
    });
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(async () => {
    sentEmails.length = 0;
    await clearCourseTestCollections();
    await seedSampleCourses();
  });

  after(async () => {
    await clearCourseTestCollections();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  async function createUserSession({ email = "student@example.com", verify = true } = {}) {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Student User",
        email,
        password: "Password123",
      }),
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);

    if (verify) {
      const otp = extractOtpFromMail(sentEmails.at(-1));
      const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });
      assert.equal(verifyRes.status, 200);
    }

    return {
      accessToken: regBody.data.accessToken,
      user: regBody.data.user,
    };
  }

  it("seeds idempotently and exposes public course catalog with filters, search, and lesson details", async () => {
    const secondSeed = await seedSampleCourses();
    assert.equal(secondSeed.seeded, false);

    const listRes = await fetch(`${baseUrl}/api/v1/courses`);
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.courses.length, 3);
    assert.equal(listBody.data.pagination.total, 3);

    const filteredRes = await fetch(
      `${baseUrl}/api/v1/courses?category=Databases&level=beginner&search=MongoDB`
    );
    const filteredBody = await filteredRes.json();
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredBody.data.courses.length, 1);
    assert.equal(filteredBody.data.courses[0].slug, "mongodb-schema-modeling-indexing");

    const invalidQueryRes = await fetch(`${baseUrl}/api/v1/courses?category=InvalidCategory`);
    assert.equal(invalidQueryRes.status, 400);

    const detailRes = await fetch(
      `${baseUrl}/api/v1/courses/full-stack-mern-architecture`
    );
    const detailBody = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailBody.data.lessons.length, 4);
    assert.equal(detailBody.data.lessons[0].videoAssetKey, undefined);
    assert.equal(detailBody.data.lessons[0].subtitles[0].assetKey, undefined);
    assert.equal(detailBody.data.lessons[0].subtitles[0].lang, "en");

    const missingRes = await fetch(`${baseUrl}/api/v1/courses/does-not-exist`);
    assert.equal(missingRes.status, 404);
  });

  it("requires verified auth on progress routes and tracks resume position, completion, and course percentage", async () => {
    const { data: catalog } = await (await fetch(`${baseUrl}/api/v1/courses`)).json();
    const course = catalog.courses[0];
    const { data: detail } = await (
      await fetch(`${baseUrl}/api/v1/courses/${course.slug}`)
    ).json();
    const lesson1 = detail.lessons[0];
    const lesson2 = detail.lessons[1];

    // Unauthenticated blocked with 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/courses/${course._id}/progress`);
    assert.equal(unauthRes.status, 401);

    // Unverified blocked with 403
    const unverified = await createUserSession({ email: "unverified@example.com", verify: false });
    const unverifiedRes = await fetch(
      `${baseUrl}/api/v1/courses/${course._id}/lessons/${lesson1._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${unverified.accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: 5 }),
      }
    );
    assert.equal(unverifiedRes.status, 403);

    // Verified user tracks partial progress (does not complete yet)
    const verified = await createUserSession({ email: "verified@example.com", verify: true });
    const partialRes = await fetch(
      `${baseUrl}/api/v1/courses/${course._id}/lessons/${lesson1._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${verified.accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: 8, durationSeconds: 20 }),
      }
    );
    const partialBody = await partialRes.json();
    assert.equal(partialRes.status, 200);
    assert.equal(partialBody.data.progress.lastLessonId, lesson1._id);
    assert.equal(partialBody.data.progress.completedLessonsCount, 0);
    assert.equal(partialBody.data.progress.completionPercentage, 0);
    assert.equal(partialBody.data.progress.lessonProgress[0].lastPositionSeconds, 8);

    // Reaching >= 90% marks lesson completed and updates course completion %
    const autoCompleteRes = await fetch(
      `${baseUrl}/api/v1/courses/${course._id}/lessons/${lesson1._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${verified.accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: 18, durationSeconds: 20 }),
      }
    );
    const autoCompleteBody = await autoCompleteRes.json();
    assert.equal(autoCompleteRes.status, 200);
    assert.equal(autoCompleteBody.data.progress.completedLessonsCount, 1);
    assert.equal(
      autoCompleteBody.data.progress.completionPercentage,
      Math.round((1 / detail.lessons.length) * 100)
    );

    // Explicit completion toggle on lesson2
    const toggleRes = await fetch(
      `${baseUrl}/api/v1/courses/${course._id}/lessons/${lesson2._id}/completion`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${verified.accessToken}`,
        },
        body: JSON.stringify({ completed: true }),
      }
    );
    const toggleBody = await toggleRes.json();
    assert.equal(toggleRes.status, 200);
    assert.equal(toggleBody.data.progress.completedLessonsCount, 2);

    // Invalid payload and mismatched IDs fail cleanly
    const badPosRes = await fetch(
      `${baseUrl}/api/v1/courses/${course._id}/lessons/${lesson1._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${verified.accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: -5 }),
      }
    );
    assert.equal(badPosRes.status, 400);

    const otherCourse = catalog.courses[1];
    const mismatchRes = await fetch(
      `${baseUrl}/api/v1/courses/${otherCourse._id}/lessons/${lesson1._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${verified.accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: 3 }),
      }
    );
    assert.equal(mismatchRes.status, 404);
  });

  it("streams video with HTTP 206 byte-ranges and serves VTT subtitles to verified users only", async () => {
    const { data: detail } = await (
      await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`)
    ).json();
    const lesson = detail.lessons[0];

    const unauthStreamRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${lesson._id}`);
    assert.equal(unauthStreamRes.status, 401);

    const unverified = await createUserSession({ email: "streamunver@example.com", verify: false });
    const unverifiedStreamRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${lesson._id}`, {
      headers: { Authorization: `Bearer ${unverified.accessToken}` },
    });
    assert.equal(unverifiedStreamRes.status, 403);

    const verified = await createUserSession({ email: "streamok@example.com", verify: true });

    const rangeRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${lesson._id}`, {
      headers: {
        Authorization: `Bearer ${verified.accessToken}`,
        Range: "bytes=0-1023",
      },
    });
    const chunk = Buffer.from(await rangeRes.arrayBuffer());
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get("content-type"), "video/mp4");
    assert.equal(rangeRes.headers.get("accept-ranges"), "bytes");
    assert.match(rangeRes.headers.get("content-range"), /^bytes 0-1023\/\d+$/);
    assert.equal(chunk.length, 1024);

    const badRangeRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${lesson._id}`, {
      headers: {
        Authorization: `Bearer ${verified.accessToken}`,
        Range: "bytes=99999999-",
      },
    });
    assert.equal(badRangeRes.status, 416);

    const subRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${lesson._id}/subtitles/en`, {
      headers: { Authorization: `Bearer ${verified.accessToken}` },
    });
    const vttText = await subRes.text();
    assert.equal(subRes.status, 200);
    assert.match(subRes.headers.get("content-type"), /text\/vtt/);
    assert.match(vttText, /^WEBVTT/);

    const badLangRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${lesson._id}/subtitles/fr`, {
      headers: { Authorization: `Bearer ${verified.accessToken}` },
    });
    assert.equal(badLangRes.status, 400);
  });

  it("isolates progress per user, enforces subscription gating, handles missing video assets, and streams real quality variants", async () => {
    const userA = await createUserSession({ email: "usera-player@example.com", verify: true });
    const userB = await createUserSession({ email: "userb-player@example.com", verify: true });

    const { data: freeDetail } = await (
      await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`)
    ).json();
    const { data: paidDetail } = await (
      await fetch(`${baseUrl}/api/v1/courses/production-nodejs-rest-api-design`)
    ).json();

    const freeCourse = freeDetail.course;
    const freeLesson = freeDetail.lessons[0];
    const paidCourse = paidDetail.course;
    const paidLesson = paidDetail.lessons[0];

    // User A saves progress at 6s; User B cannot hijack or overwrite User A's progress
    await fetch(`${baseUrl}/api/v1/courses/${freeCourse._id}/lessons/${freeLesson._id}/progress`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userA.accessToken}`,
      },
      body: JSON.stringify({ positionSeconds: 6, durationSeconds: 18 }),
    });

    await fetch(`${baseUrl}/api/v1/courses/${freeCourse._id}/lessons/${freeLesson._id}/progress`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({
        userId: userA.user._id,
        positionSeconds: 17,
        durationSeconds: 18,
      }),
    });

    const userAProgressRes = await fetch(`${baseUrl}/api/v1/courses/${freeCourse._id}/progress`, {
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    const userAProgressBody = await userAProgressRes.json();
    assert.equal(userAProgressRes.status, 200);
    assert.equal(userAProgressBody.data.progress.lessonProgress[0].lastPositionSeconds, 6);
    assert.equal(userAProgressBody.data.progress.lessonProgress[0].completed, false);

    // Free user blocked from updating progress or streaming Silver-tier course (403)
    const blockedProgressRes = await fetch(
      `${baseUrl}/api/v1/courses/${paidCourse._id}/lessons/${paidLesson._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userA.accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: 4 }),
      }
    );
    assert.equal(blockedProgressRes.status, 403);

    const blockedStreamRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${paidLesson._id}`, {
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    assert.equal(blockedStreamRes.status, 403);

    // Unavailable video file on disk returns 404
    const missingFileLesson = await Lesson.create({
      courseId: freeCourse._id,
      title: "Missing File Lesson",
      slug: "missing-file-lesson",
      order: 99,
      durationSeconds: 30,
      videoAssetKey: "does-not-exist.mp4",
    });

    const missingVideoRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${missingFileLesson._id}`,
      {
        headers: { Authorization: `Bearer ${userA.accessToken}` },
      }
    );
    assert.equal(missingVideoRes.status, 404);

    // Multi-quality source streaming when multiple real sources exist
    await Lesson.updateOne(
      { _id: freeLesson._id },
      {
        $set: {
          videoSources: [
            { quality: "720p", label: "720p HD", assetKey: "sample-mern-intro.mp4" },
            { quality: "360p", label: "360p SD", assetKey: "sample-react-state.mp4" },
          ],
        },
      }
    );

    const detailWithSourcesRes = await fetch(
      `${baseUrl}/api/v1/courses/full-stack-mern-architecture`
    );
    const detailWithSources = await detailWithSourcesRes.json();
    assert.equal(detailWithSources.data.lessons[0].videoSources.length, 2);
    assert.equal(detailWithSources.data.lessons[0].videoSources[0].assetKey, undefined);

    const qualityRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=360p`,
      {
        headers: {
          Authorization: `Bearer ${userA.accessToken}`,
          Range: "bytes=0-255",
        },
      }
    );
    assert.equal(qualityRes.status, 206);

    const badQualityRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=4k`,
      {
        headers: { Authorization: `Bearer ${userA.accessToken}` },
      }
    );
    assert.equal(badQualityRes.status, 404);
  });

  it("enforces short-lived lesson-scoped stream tokens and subscription maxQuality caps", async () => {
    const freeDetailRes = await fetch(`${baseUrl}/api/v1/courses/full-stack-mern-architecture`);
    const freeDetail = await freeDetailRes.json();
    const freeLesson = freeDetail.data.lessons[0];
    const paidDetailRes = await fetch(`${baseUrl}/api/v1/courses/production-nodejs-rest-api-design`);
    const paidDetail = await paidDetailRes.json();
    const paidLesson = paidDetail.data.lessons[0];

    await Lesson.updateOne(
      { _id: freeLesson._id },
      {
        $set: {
          videoSources: [
            { quality: "360p", label: "360p SD", assetKey: "sample-react-state.mp4" },
            { quality: "720p", label: "720p HD", assetKey: "sample-mern-intro.mp4" },
            { quality: "4k", label: "4K Ultra", assetKey: "sample-mern-intro.mp4" },
          ],
        },
      }
    );

    const freeUser = await createUserSession({ email: "stream-free@example.com" });
    const otherUser = await createUserSession({ email: "stream-other@example.com" });

    // Free user gets short-lived stream token for accessible lesson
    const tokenRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${freeLesson._id}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${freeUser.accessToken}`,
      },
      body: JSON.stringify({}),
    });
    const tokenBody = await tokenRes.json();
    assert.equal(tokenRes.status, 200);
    assert.equal(tokenBody.data.tokenType, "stream");
    assert.equal(tokenBody.data.maxQuality, "480p");
    const streamToken = tokenBody.data.token;
    assert.ok(streamToken);

    // Valid stream token supports 206 Partial Content Range streaming & subtitles without cookies/headers
    const rangeRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=360p&token=${encodeURIComponent(streamToken)}`,
      { headers: { Range: "bytes=0-255" } }
    );
    assert.equal(rangeRes.status, 206);
    assert.match(rangeRes.headers.get("content-range"), /^bytes 0-255\/\d+$/);
    assert.equal(rangeRes.headers.get("cache-control"), "no-store");

    const subtitleRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}/subtitles/en?token=${encodeURIComponent(streamToken)}`
    );
    assert.equal(subtitleRes.status, 200);
    assert.equal(subtitleRes.headers.get("cache-control"), "no-store");
    assert.match(await subtitleRes.text(), /WEBVTT/);

    // Free user (480p maxQuality) cannot request 720p or 4k streams (403)
    const blockedQualityRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=720p&token=${encodeURIComponent(streamToken)}`
    );
    assert.equal(blockedQualityRes.status, 403);

    // Bronze user (720p maxQuality) can stream 720p, but is blocked from 4k
    await UserSubscription.findOneAndUpdate(
      { userId: freeUser.user._id },
      {
        $set: {
          planCode: "bronze",
          status: "active",
          startedAt: new Date(),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      },
      { upsert: true }
    );
    const bronze720Res = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=720p&token=${encodeURIComponent(streamToken)}`,
      { headers: { Range: "bytes=0-63" } }
    );
    assert.equal(bronze720Res.status, 206);

    const bronze4kRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=4k&token=${encodeURIComponent(streamToken)}`
    );
    assert.equal(bronze4kRes.status, 403);

    // Renewal re-authorizes user & plan cleanly and replaces expired stream tokens
    const renewedTokenRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${freeLesson._id}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${freeUser.accessToken}`,
      },
      body: JSON.stringify({ quality: "720p", renew: true }),
    });
    const renewedTokenBody = await renewedTokenRes.json();
    assert.equal(renewedTokenRes.status, 200);
    assert.equal(renewedTokenBody.data.renewed, true);
    assert.ok(renewedTokenBody.data.token);

    const renewedRangeRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?quality=720p&token=${encodeURIComponent(renewedTokenBody.data.token)}`,
      { headers: { Range: "bytes=64-127" } }
    );
    assert.equal(renewedRangeRes.status, 206);
    assert.equal(renewedRangeRes.headers.get("cache-control"), "no-store");

    // Renewal is rejected immediately if subscription expires or is downgraded
    await UserSubscription.updateOne(
      { userId: freeUser.user._id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const downgradedRenewRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}/token`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${freeUser.accessToken}`,
        },
        body: JSON.stringify({ quality: "720p", renew: true }),
      }
    );
    assert.equal(downgradedRenewRes.status, 403);

    // Stream token cannot access another lesson (403), and Free user cannot mint token for paid lesson (403)
    const secondFreeLesson = freeDetail.data.lessons[1];
    const wrongLessonRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${secondFreeLesson._id}?token=${encodeURIComponent(streamToken)}`
    );
    assert.equal(wrongLessonRes.status, 403);

    const paidTokenRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${paidLesson._id}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${otherUser.accessToken}` },
    });
    assert.equal(paidTokenRes.status, 403);

    // Expired or invalid stream tokens are rejected (401)
    const expiredStreamToken = jwt.sign(
      {
        sub: freeUser.user._id,
        tokenType: "stream",
        lessonId: freeLesson._id,
        tokenVersion: 0,
      },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: -1 }
    );
    const expiredRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?token=${encodeURIComponent(expiredStreamToken)}`
    );
    assert.equal(expiredRes.status, 401);

    const accessTokenAsStreamRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?token=${encodeURIComponent(freeUser.accessToken)}`
    );
    assert.equal(accessTokenAsStreamRes.status, 401);

    // Logout increments tokenVersion and immediately invalidates previously issued stream tokens
    await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${freeUser.accessToken}` },
    });
    const revokedStreamRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${freeLesson._id}?token=${encodeURIComponent(streamToken)}`
    );
    assert.equal(revokedStreamRes.status, 401);
  });
});
