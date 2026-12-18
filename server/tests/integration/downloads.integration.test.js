import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_downloads";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";

const TEST_RZP_KEY_ID = "rzp_test_downloads_demo";
const TEST_RZP_KEY_SECRET = "test_razorpay_secret_at_least_24_chars";

const { createApp } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { Course } = await import("../../src/models/course.model.js");
const { CourseProgress } = await import("../../src/models/courseProgress.model.js");
const { DownloadQuota } = await import("../../src/models/downloadQuota.model.js");
const { DownloadRecord } = await import("../../src/models/downloadRecord.model.js");
const { MonthlyDownloadQuota } = await import(
  "../../src/models/monthlyDownloadQuota.model.js"
);
const { Invoice } = await import("../../src/models/invoice.model.js");
const { Lesson } = await import("../../src/models/lesson.model.js");
const { OtpToken } = await import("../../src/models/otpToken.model.js");
const { PaymentTransaction } = await import("../../src/models/paymentTransaction.model.js");
const { SubscriptionPlan } = await import("../../src/models/subscriptionPlan.model.js");
const { User } = await import("../../src/models/user.model.js");
const { UserSubscription } = await import("../../src/models/userSubscription.model.js");
const { seedSampleCourses } = await import("../../src/modules/courses/course.seed.js");
const { getUtcDayInfo } = await import("../../src/modules/downloads/download.service.js");
const { seedSubscriptionPlans } = await import(
  "../../src/modules/subscriptions/subscription.seed.js"
);

function extractOtpFromMail(mail) {
  const match = /\b(\d{6})\b/.exec(mail.text);
  assert.ok(match);
  return match[1];
}

function signTestPayment(orderId, paymentId) {
  return crypto
    .createHmac("sha256", TEST_RZP_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

async function clearAllDownloadTestCollections() {
  await Promise.all([
    Course.deleteMany({}),
    Lesson.deleteMany({}),
    CourseProgress.deleteMany({}),
    DownloadQuota.deleteMany({}),
    MonthlyDownloadQuota.deleteMany({}),
    DownloadRecord.deleteMany({}),
    SubscriptionPlan.deleteMany({}),
    UserSubscription.deleteMany({}),
    PaymentTransaction.deleteMany({}),
    Invoice.deleteMany({}),
    User.deleteMany({}),
    OtpToken.deleteMany({}),
  ]);
}

before(async () => {
  const connected = await connectDB();
  assert.equal(connected, true, "Test MongoDB must be reachable");
  await Promise.all([
    Course.syncIndexes(),
    Lesson.syncIndexes(),
    DownloadQuota.syncIndexes(),
    MonthlyDownloadQuota.syncIndexes(),
    DownloadRecord.syncIndexes(),
    SubscriptionPlan.syncIndexes(),
    UserSubscription.syncIndexes(),
    PaymentTransaction.syncIndexes(),
    Invoice.syncIndexes(),
    User.syncIndexes(),
  ]);
});

after(async () => {
  await clearAllDownloadTestCollections();
  await disconnectDB();
});

describe("Module 4: Controlled Video Downloads API", () => {
  let server;
  let baseUrl;
  let orderCounter = 0;
  const sentEmails = [];

  before(async () => {
    const app = createApp({
      authLimiters: {
        register: { limit: 100 },
        login: { limit: 100 },
        refresh: { limit: 100 },
        otp: { limit: 100 },
      },
      downloadLimiters: { limit: 100 },
      mailSender: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `dl-test-${sentEmails.length}` };
      },
      paymentGateway: {
        keyId: TEST_RZP_KEY_ID,
        keySecret: TEST_RZP_KEY_SECRET,
        createOrder: async ({ amountPaise, currency }) => {
          orderCounter += 1;
          return {
            orderId: `order_dl_${orderCounter}`,
            amountPaise,
            currency,
            keyId: TEST_RZP_KEY_ID,
          };
        },
      },
    });
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(async () => {
    orderCounter = 0;
    sentEmails.length = 0;
    await clearAllDownloadTestCollections();
    await seedSubscriptionPlans();
    await seedSampleCourses();
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  async function createUser(email, { verify = true, planCode = "free" } = {}) {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Download Learner", email, password: "Password123" }),
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);
    const accessToken = regBody.data.accessToken;

    if (verify) {
      const otp = extractOtpFromMail(sentEmails.at(-1));
      const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });
      assert.equal(verifyRes.status, 200);
    }

    if (planCode !== "free") {
      const orderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ planCode }),
      });
      const orderData = (await orderRes.json()).data;
      const paymentId = `pay_${planCode}_${orderCounter}`;
      const payRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          razorpayOrderId: orderData.orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signTestPayment(orderData.orderId, paymentId),
        }),
      });
      assert.equal(payRes.status, 200);
    }

    return { accessToken, user: regBody.data.user };
  }

  async function getCourseLessons(slug) {
    const res = await fetch(`${baseUrl}/api/v1/courses/${slug}`);
    const body = await res.json();
    assert.equal(res.status, 200);
    return body.data.lessons;
  }

  it("enforces auth, email verification, subscription gating, and file availability", async () => {
    const freeLessons = await getCourseLessons("full-stack-mern-architecture");
    const bronzeLessons = await getCourseLessons("mongodb-schema-modeling-indexing");

    const unauthRes = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`,
      { method: "POST" }
    );
    assert.equal(unauthRes.status, 401);

    const unverified = await createUser("unverified@example.com", { verify: false });
    const unverifiedRes = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${unverified.accessToken}` },
      }
    );
    assert.equal(unverifiedRes.status, 403);

    const freeUser = await createUser("free-gate@example.com", { verify: true });
    const gatedRes = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${bronzeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${freeUser.accessToken}` },
      }
    );
    assert.equal(gatedRes.status, 403);

    const badIdRes = await fetch(`${baseUrl}/api/v1/downloads/lessons/not-an-id/request`, {
      method: "POST",
      headers: { Authorization: `Bearer ${freeUser.accessToken}` },
    });
    assert.equal(badIdRes.status, 400);

    // Missing physical file returns 404 without burning quota
    await Lesson.updateOne({ _id: freeLessons[0]._id }, { $set: { videoAssetKey: "missing.mp4" } });
    const missingFileRes = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${freeUser.accessToken}` },
      }
    );
    assert.equal(missingFileRes.status, 404);
  });

  it("enforces daily quotas across Free (1), Bronze (3), Silver (10), and Gold (25) plans", async () => {
    const freeLessons = await getCourseLessons("full-stack-mern-architecture");
    const bronzeLessons = await getCourseLessons("mongodb-schema-modeling-indexing");

    // Free: 1 video/day
    const freeUser = await createUser("tier-free@example.com", { planCode: "free" });
    const req1 = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${freeUser.accessToken}` },
      }
    );
    const req1Body = await req1.json();
    assert.equal(req1.status, 201);
    assert.equal(req1Body.data.quota.dailyLimit, 1);
    assert.equal(req1Body.data.quota.remainingToday, 0);

    const fileRes = await fetch(`${baseUrl}/api/v1${req1Body.data.streamUrl}`, {
      headers: { Authorization: `Bearer ${freeUser.accessToken}` },
    });
    const fileBytes = Buffer.from(await fileRes.arrayBuffer());
    assert.equal(fileRes.status, 200);
    assert.match(fileRes.headers.get("content-disposition"), /attachment; filename="/);
    assert.equal(fileBytes.length, req1Body.data.fileSizeBytes);

    // 2nd distinct video on Free exceeds daily quota -> 429
    const req2 = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[1]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${freeUser.accessToken}` },
      }
    );
    assert.equal(req2.status, 429);

    // Bronze: 3 videos/day
    const bronzeUser = await createUser("tier-bronze@example.com", { planCode: "bronze" });
    const bronzePool = [freeLessons[0], freeLessons[1], bronzeLessons[0], bronzeLessons[1]];
    for (let i = 0; i < 3; i += 1) {
      const r = await fetch(`${baseUrl}/api/v1/downloads/lessons/${bronzePool[i]._id}/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${bronzeUser.accessToken}` },
      });
      assert.equal(r.status, 201);
    }
    const bronzeOver = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${bronzePool[3]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${bronzeUser.accessToken}` },
      }
    );
    assert.equal(bronzeOver.status, 429);

    // Silver: 10 videos/day & Gold: 25 videos/day
    const silverUser = await createUser("tier-silver@example.com", { planCode: "silver" });
    const silverQuota = (
      await (
        await fetch(`${baseUrl}/api/v1/downloads/quota`, {
          headers: { Authorization: `Bearer ${silverUser.accessToken}` },
        })
      ).json()
    ).data.quota;
    assert.equal(silverQuota.dailyLimit, 10);
    assert.equal(silverQuota.remainingToday, 10);

    const goldUser = await createUser("tier-gold@example.com", { planCode: "gold" });
    const goldQuota = (
      await (
        await fetch(`${baseUrl}/api/v1/downloads/quota`, {
          headers: { Authorization: `Bearer ${goldUser.accessToken}` },
        })
      ).json()
    ).data.quota;
    assert.equal(goldQuota.dailyLimit, 25);
    assert.equal(goldQuota.timezone, "UTC");
  });

  it("prevents duplicate downloads and concurrent quota bypass via Promise.all", async () => {
    const freeLessons = await getCourseLessons("full-stack-mern-architecture");

    // 1) Simultaneous requests for the SAME lesson -> one 201, one 409
    const sameRaceUser = await createUser("race-same@example.com", { planCode: "bronze" });
    const [sameA, sameB] = await Promise.all([
      fetch(`${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sameRaceUser.accessToken}` },
      }),
      fetch(`${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sameRaceUser.accessToken}` },
      }),
    ]);
    assert.deepEqual([sameA.status, sameB.status].sort(), [201, 409]);

    const sameQuota = (
      await (
        await fetch(`${baseUrl}/api/v1/downloads/quota`, {
          headers: { Authorization: `Bearer ${sameRaceUser.accessToken}` },
        })
      ).json()
    ).data.quota;
    assert.equal(sameQuota.usedToday, 1);

    // 2) Simultaneous requests for DIFFERENT lessons on Free (limit 1) -> one 201, one 429
    const diffRaceUser = await createUser("race-diff@example.com", { planCode: "free" });
    const [diffA, diffB] = await Promise.all([
      fetch(`${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${diffRaceUser.accessToken}` },
      }),
      fetch(`${baseUrl}/api/v1/downloads/lessons/${freeLessons[1]._id}/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${diffRaceUser.accessToken}` },
      }),
    ]);
    assert.deepEqual([diffA.status, diffB.status].sort(), [201, 429]);

    // 3) Re-downloading same completed lesson returns 409 and re-using download file token returns 409
    const winnerBody = await (diffA.status === 201 ? diffA : diffB).json();
    const fileRes = await fetch(`${baseUrl}/api/v1${winnerBody.data.streamUrl}`, {
      headers: { Authorization: `Bearer ${diffRaceUser.accessToken}` },
    });
    await fileRes.arrayBuffer();
    assert.equal(fileRes.status, 200);

    const replayFileRes = await fetch(`${baseUrl}/api/v1${winnerBody.data.streamUrl}`, {
      headers: { Authorization: `Bearer ${diffRaceUser.accessToken}` },
    });
    assert.equal(replayFileRes.status, 409);

    const repeatLessonId =
      diffA.status === 201 ? freeLessons[0]._id : freeLessons[1]._id;
    const duplicateReqRes = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${repeatLessonId}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${diffRaceUser.accessToken}` },
      }
    );
    assert.equal(duplicateReqRes.status, 409);
  });

  it("handles interrupted downloads, retries without extra quota, history, expiry, and daily reset", async () => {
    const freeLessons = await getCourseLessons("full-stack-mern-architecture");
    const bronzeLessons = await getCourseLessons("mongodb-schema-modeling-indexing");
    const { accessToken, user } = await createUser("retry-reset@example.com", {
      planCode: "bronze",
    });

    // Request -> cancel/interrupt -> retry succeeds without burning an extra quota slot
    const firstReq = await (
      await fetch(`${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      })
    ).json();

    const cancelRes = await fetch(
      `${baseUrl}/api/v1/downloads/${firstReq.data.downloadId}/cancel`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ reason: "Network dropped" }),
      }
    );
    const cancelBody = await cancelRes.json();
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelBody.data.record.status, "interrupted");

    const retryReqRes = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const retryBody = await retryReqRes.json();
    assert.equal(retryReqRes.status, 200);
    assert.equal(retryBody.data.isRetry, true);
    assert.equal(retryBody.data.quota.usedToday, 1);

    const fileRes = await fetch(`${baseUrl}/api/v1${retryBody.data.streamUrl}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    await fileRes.arrayBuffer();
    assert.equal(fileRes.status, 200);

    // Download history contains completed record with course & lesson info
    const histRes = await fetch(`${baseUrl}/api/v1/downloads/history`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const histBody = await histRes.json();
    assert.equal(histRes.status, 200);
    assert.equal(histBody.data.records.length, 1);
    assert.equal(histBody.data.records[0].status, "completed");
    assert.equal(histBody.data.records[0].retryCount, 1);
    assert.equal(histBody.data.records[0].planCode, "bronze");
    assert.ok(histBody.data.records[0].course.title);
    assert.ok(histBody.data.records[0].lesson.title);

    // Daily UTC reset: move existing quota & record to yesterday -> today's quota resets to 0/3
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const yesterdayKey = getUtcDayInfo(yesterday).dayKey;
    await DownloadQuota.updateMany({ userId: user._id }, { $set: { dayKey: yesterdayKey } });
    await DownloadRecord.updateMany({ userId: user._id }, { $set: { dayKey: yesterdayKey } });

    const resetQuota = (
      await (
        await fetch(`${baseUrl}/api/v1/downloads/quota`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
      ).json()
    ).data.quota;
    assert.equal(resetQuota.usedToday, 0);
    assert.equal(resetQuota.remainingToday, 3);

    // Same lesson can be downloaded again on the new UTC day
    const nextDayReq = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${freeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(nextDayReq.status, 201);

    // Expired Bronze subscription automatically downgrades to Free and blocks Bronze course download
    await UserSubscription.updateOne(
      { userId: user._id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredBronzeReq = await fetch(
      `${baseUrl}/api/v1/downloads/lessons/${bronzeLessons[0]._id}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(expiredBronzeReq.status, 403);
  });

  it("enforces monthly download quotas safely under concurrent bursts", async () => {
    const freeLessons = await getCourseLessons("full-stack-mern-architecture");
    const extraLessons = await Lesson.insertMany([
      {
        courseId: freeLessons[0].courseId,
        title: "Monthly Cap Lesson A",
        slug: "monthly-cap-lesson-a",
        order: 50,
        durationSeconds: 30,
        videoAssetKey: "sample-mern-intro.mp4",
      },
      {
        courseId: freeLessons[0].courseId,
        title: "Monthly Cap Lesson B",
        slug: "monthly-cap-lesson-b",
        order: 51,
        durationSeconds: 30,
        videoAssetKey: "sample-mern-intro.mp4",
      },
      {
        courseId: freeLessons[0].courseId,
        title: "Monthly Cap Lesson C",
        slug: "monthly-cap-lesson-c",
        order: 52,
        durationSeconds: 30,
        videoAssetKey: "sample-mern-intro.mp4",
      },
    ]);

    // Configure Free plan with higher dailyDownloads but monthlyDownloads: 2 to test monthly cap isolation
    await SubscriptionPlan.updateOne(
      { code: "free" },
      { $set: { "limits.dailyDownloads": 10, "limits.monthlyDownloads": 2 } }
    );

    const { accessToken } = await createUser("monthly-cap@example.com", { planCode: "free" });

    // Send 3 concurrent download requests for 3 distinct lessons -> at most 2 can succeed
    const responses = await Promise.all(
      extraLessons.map((lesson) =>
        fetch(`${baseUrl}/api/v1/downloads/lessons/${lesson._id}/request`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        })
      )
    );

    const statuses = responses.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 201, 429]);

    const quotaRes = await fetch(`${baseUrl}/api/v1/downloads/quota`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const quotaJson = await quotaRes.json();
    assert.equal(quotaRes.status, 200);
    assert.equal(quotaJson.data.quota.monthlyLimit, 2);
    assert.equal(quotaJson.data.quota.usedThisMonth, 2);
    assert.equal(quotaJson.data.quota.remainingThisMonth, 0);
  });
});

describe("Download Rate Limiting", () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp({
      authLimiters: { register: { limit: 50 }, otp: { limit: 50 } },
      downloadLimiters: { limit: 2 },
      mailSender: async () => ({ messageId: "dl-rate" }),
    });
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("returns HTTP 429 when download request rate limit is exceeded", async () => {
    for (let i = 0; i < 2; i += 1) {
      const res = await fetch(`${baseUrl}/api/v1/downloads/lessons/invalid/request`, {
        method: "POST",
      });
      assert.equal(res.status, 401);
    }

    const limitedRes = await fetch(`${baseUrl}/api/v1/downloads/lessons/invalid/request`, {
      method: "POST",
    });
    assert.equal(limitedRes.status, 429);
  });
});
