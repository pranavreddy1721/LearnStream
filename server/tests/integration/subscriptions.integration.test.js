import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_subscriptions";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";

const TEST_RZP_KEY_ID = "rzp_test_learnstream_demo";
const TEST_RZP_KEY_SECRET = "test_razorpay_secret_at_least_24_chars";
const TEST_RZP_WEBHOOK_SECRET = "test_razorpay_webhook_secret_24_chars";

const { createApp } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { Course } = await import("../../src/models/course.model.js");
const { CourseProgress } = await import("../../src/models/courseProgress.model.js");
const { Invoice } = await import("../../src/models/invoice.model.js");
const { Lesson } = await import("../../src/models/lesson.model.js");
const { OtpToken } = await import("../../src/models/otpToken.model.js");
const { PaymentTransaction } = await import("../../src/models/paymentTransaction.model.js");
const { SubscriptionPlan } = await import("../../src/models/subscriptionPlan.model.js");
const { User } = await import("../../src/models/user.model.js");
const { UserSubscription } = await import("../../src/models/userSubscription.model.js");
const { seedSampleCourses } = await import("../../src/modules/courses/course.seed.js");
const { seedSubscriptionPlans } = await import(
  "../../src/modules/subscriptions/subscription.seed.js"
);

function extractOtpFromMail(mail) {
  const match = /\b(\d{6})\b/.exec(mail.text);
  assert.ok(match);
  return match[1];
}

function signTestRazorpayPayment(orderId, paymentId) {
  return crypto
    .createHmac("sha256", TEST_RZP_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function signTestRazorpayWebhook(rawBody) {
  return crypto
    .createHmac("sha256", TEST_RZP_WEBHOOK_SECRET)
    .update(rawBody, "utf8")
    .digest("hex");
}

async function clearSubscriptionCollections() {
  await Promise.all([
    Course.deleteMany({}),
    Lesson.deleteMany({}),
    CourseProgress.deleteMany({}),
    SubscriptionPlan.deleteMany({}),
    UserSubscription.deleteMany({}),
    PaymentTransaction.deleteMany({}),
    Invoice.deleteMany({}),
    User.deleteMany({}),
    OtpToken.deleteMany({}),
  ]);
}

describe("Module 3: Subscriptions, Razorpay Test Mode & Access Gating API", () => {
  let server;
  let baseUrl;
  let orderCounter = 0;
  const sentEmails = [];

  before(async () => {
    const connected = await connectDB();
    assert.equal(connected, true, "Test MongoDB must be reachable");
    await Promise.all([
      Course.syncIndexes(),
      Lesson.syncIndexes(),
      SubscriptionPlan.syncIndexes(),
      UserSubscription.syncIndexes(),
      PaymentTransaction.syncIndexes(),
      Invoice.syncIndexes(),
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
        return { messageId: `sub-test-${sentEmails.length}` };
      },
      paymentGateway: {
        keyId: TEST_RZP_KEY_ID,
        keySecret: TEST_RZP_KEY_SECRET,
        webhookSecret: TEST_RZP_WEBHOOK_SECRET,
        createOrder: async ({ amountPaise, currency }) => {
          orderCounter += 1;
          return {
            orderId: `order_test_${orderCounter}`,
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
    await clearSubscriptionCollections();
    await seedSubscriptionPlans();
    await seedSampleCourses();
  });

  after(async () => {
    await clearSubscriptionCollections();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  async function registerVerifiedUser(email = "subuser@example.com") {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Subscriber User",
        email,
        password: "Password123",
      }),
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);

    const otp = extractOtpFromMail(sentEmails.at(-1));
    const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp }),
    });
    assert.equal(verifyRes.status, 200);

    return {
      accessToken: regBody.data.accessToken,
      user: regBody.data.user,
    };
  }

  async function getCourseLesson(slug) {
    const res = await fetch(`${baseUrl}/api/v1/courses/${slug}`);
    const body = await res.json();
    assert.equal(res.status, 200);
    return { course: body.data.course, lesson: body.data.lessons[0] };
  }

  it("exposes configurable plans and defaults new users to Free with course access gating", async () => {
    const plansRes = await fetch(`${baseUrl}/api/v1/subscriptions/plans`);
    const plansBody = await plansRes.json();
    assert.equal(plansRes.status, 200);
    assert.deepEqual(
      plansBody.data.plans.map((p) => p.code),
      ["free", "bronze", "silver", "gold"]
    );

    const { accessToken } = await registerVerifiedUser("free@example.com");
    const mySubRes = await fetch(`${baseUrl}/api/v1/subscriptions/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const mySubBody = await mySubRes.json();
    assert.equal(mySubRes.status, 200);
    assert.equal(mySubBody.data.subscription.planCode, "free");

    const freeCourse = await getCourseLesson("full-stack-mern-architecture");
    const bronzeCourse = await getCourseLesson("mongodb-schema-modeling-indexing");

    const freeStreamRes = await fetch(`${baseUrl}/api/v1/stream/lessons/${freeCourse.lesson._id}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(freeStreamRes.status, 200);

    const bronzeStreamRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${bronzeCourse.lesson._id}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(bronzeStreamRes.status, 403);

    const bronzeProgressRes = await fetch(
      `${baseUrl}/api/v1/courses/${bronzeCourse.course._id}/lessons/${bronzeCourse.lesson._id}/progress`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ positionSeconds: 5 }),
      }
    );
    assert.equal(bronzeProgressRes.status, 403);
  });

  it("handles subscribe, signature verification, idempotency, upgrades, invoices, and failed payments", async () => {
    const { accessToken } = await registerVerifiedUser("payer@example.com");
    const bronzeCourse = await getCourseLesson("mongodb-schema-modeling-indexing");
    const silverCourse = await getCourseLesson("production-nodejs-rest-api-design");

    // Bad signature attempt must fail with 400 and record failed transaction
    const badOrderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ planCode: "bronze" }),
    });
    const badOrderBody = await badOrderRes.json();
    assert.equal(badOrderRes.status, 201);
    assert.equal(badOrderBody.data.amountPaise, 29900);

    const badVerifyRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: badOrderBody.data.orderId,
        razorpayPaymentId: "pay_tampered_1",
        razorpaySignature: "invalid_signature_hex",
      }),
    });
    assert.equal(badVerifyRes.status, 400);

    // Cancelled checkout flow records cancellation cleanly
    const cancelOrderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ planCode: "bronze" }),
    });
    const cancelOrderBody = await cancelOrderRes.json();
    const failRecordRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/fail`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: cancelOrderBody.data.orderId,
        status: "cancelled",
        reason: "User closed checkout modal",
      }),
    });
    assert.equal(failRecordRes.status, 200);

    // Successful Bronze checkout + server signature verification
    const bronzeOrderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ planCode: "bronze" }),
    });
    const bronzeOrder = (await bronzeOrderRes.json()).data;
    const paymentId1 = "pay_bronze_valid_1";
    const sig1 = signTestRazorpayPayment(bronzeOrder.orderId, paymentId1);

    const verifyRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: bronzeOrder.orderId,
        razorpayPaymentId: paymentId1,
        razorpaySignature: sig1,
      }),
    });
    const verifyBody = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyBody.data.alreadyProcessed, false);
    assert.equal(verifyBody.data.subscription.planCode, "bronze");
    assert.ok(verifyBody.data.invoice.invoiceNumber.startsWith("LS-INV-"));

    // Idempotent duplicate verification returns cleanly without creating duplicate invoices
    const dupVerifyRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: bronzeOrder.orderId,
        razorpayPaymentId: paymentId1,
        razorpaySignature: sig1,
      }),
    });
    const dupVerifyBody = await dupVerifyRes.json();
    assert.equal(dupVerifyRes.status, 200);
    assert.equal(dupVerifyBody.data.alreadyProcessed, true);

    // Bronze unlocks Bronze course but NOT Silver course
    const bronzeAccessRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${bronzeCourse.lesson._id}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(bronzeAccessRes.status, 200);

    const silverBlockedRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${silverCourse.lesson._id}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(silverBlockedRes.status, 403);

    // Upgrade Bronze -> Silver
    const silverOrderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ planCode: "silver" }),
    });
    const silverOrder = (await silverOrderRes.json()).data;

    // Reusing paymentId1 on another order must be rejected (409)
    const reusePayRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: silverOrder.orderId,
        razorpayPaymentId: paymentId1,
        razorpaySignature: signTestRazorpayPayment(silverOrder.orderId, paymentId1),
      }),
    });
    assert.equal(reusePayRes.status, 409);

    const silverVerifyRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: silverOrder.orderId,
        razorpayPaymentId: "pay_silver_valid_2",
        razorpaySignature: signTestRazorpayPayment(silverOrder.orderId, "pay_silver_valid_2"),
      }),
    });
    assert.equal(silverVerifyRes.status, 200);

    const silverAccessRes = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${silverCourse.lesson._id}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(silverAccessRes.status, 200);

    // Transactions & Invoices APIs
    const txRes = await fetch(`${baseUrl}/api/v1/subscriptions/transactions`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const txBody = await txRes.json();
    assert.equal(txRes.status, 200);
    assert.equal(txBody.data.transactions.length, 4);

    const invListRes = await fetch(`${baseUrl}/api/v1/subscriptions/invoices`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const invListBody = await invListRes.json();
    assert.equal(invListRes.status, 200);
    assert.equal(invListBody.data.invoices.length, 2);

    const singleInvRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/invoices/${invListBody.data.invoices[0]._id}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(singleInvRes.status, 200);

    // Another user cannot view this user's invoice (404)
    const otherUser = await registerVerifiedUser("other@example.com");
    const forbiddenInvRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/invoices/${invListBody.data.invoices[0]._id}`,
      {
        headers: { Authorization: `Bearer ${otherUser.accessToken}` },
      }
    );
    assert.equal(forbiddenInvRes.status, 404);
  });

  it("supports downgrade, cancellation, and automatic downgrade to Free after expiry", async () => {
    const { accessToken, user } = await registerVerifiedUser("lifecycle@example.com");
    const bronzeCourse = await getCourseLesson("mongodb-schema-modeling-indexing");
    const silverCourse = await getCourseLesson("production-nodejs-rest-api-design");

    // Upgrade to Gold
    const goldOrder = (
      await (
        await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ planCode: "gold" }),
        })
      ).json()
    ).data;

    await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: goldOrder.orderId,
        razorpayPaymentId: "pay_gold_1",
        razorpaySignature: signTestRazorpayPayment(goldOrder.orderId, "pay_gold_1"),
      }),
    });

    // Downgrade Gold -> Bronze immediately -> Silver course is now blocked (403) while Bronze works (200)
    const downgradeRes = await fetch(`${baseUrl}/api/v1/subscriptions/downgrade`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ planCode: "bronze", immediate: true }),
    });
    const downgradeBody = await downgradeRes.json();
    assert.equal(downgradeRes.status, 200);
    assert.equal(downgradeBody.data.subscription.planCode, "bronze");

    const silverBlocked = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${silverCourse.lesson._id}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    assert.equal(silverBlocked.status, 403);

    // Cancel renewal -> keeps Bronze until expiry
    const cancelRes = await fetch(`${baseUrl}/api/v1/subscriptions/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const cancelBody = await cancelRes.json();
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelBody.data.subscription.cancelAtPeriodEnd, true);
    assert.equal(cancelBody.data.subscription.planCode, "bronze");

    // Simulate expiry -> automatic downgrade to Free and Bronze course blocked (403)
    await UserSubscription.updateOne(
      { userId: user._id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );

    const postExpirySubRes = await fetch(`${baseUrl}/api/v1/subscriptions/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const postExpirySubBody = await postExpirySubRes.json();
    assert.equal(postExpirySubRes.status, 200);
    assert.equal(postExpirySubBody.data.subscription.planCode, "free");
    assert.equal(postExpirySubBody.data.subscription.lastExpiredPlanCode, "bronze");

    const bronzeBlockedAfterExpiry = await fetch(
      `${baseUrl}/api/v1/stream/lessons/${bronzeCourse.lesson._id}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    assert.equal(bronzeBlockedAfterExpiry.status, 403);
  });

  it("verifies Razorpay webhooks idempotently, rejects invalid signatures/forged amounts, and ignores out-of-order failure webhooks", async () => {
    const { user, accessToken } = await registerVerifiedUser("webhook-learner@example.com");
    const learnerId = user._id || user.id;

    const orderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ planCode: "silver" }),
    });
    const orderData = (await orderRes.json()).data;
    assert.equal(orderRes.status, 201);

    const forgedBody = JSON.stringify({
      event: "payment.captured",
      created_at: 1735000000,
      payload: {
        payment: {
          entity: {
            id: "pay_webhook_forged_amt",
            order_id: orderData.orderId,
            amount: 100,
            currency: "INR",
          },
        },
      },
    });

    // 1. Invalid webhook signature -> 401
    const badSigRes = await fetch(`${baseUrl}/api/v1/subscriptions/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": "invalid_signature",
        "x-razorpay-event-id": "evt_bad_sig",
      },
      body: forgedBody,
    });
    assert.equal(badSigRes.status, 401);

    // 2. Signed webhook with forged amount -> 409 and does NOT activate subscription
    const forgedAmountRes = await fetch(`${baseUrl}/api/v1/subscriptions/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signTestRazorpayWebhook(forgedBody),
        "x-razorpay-event-id": "evt_forged_amount",
      },
      body: forgedBody,
    });
    assert.equal(forgedAmountRes.status, 409);

    const subStillFree = await UserSubscription.findOne({ userId: learnerId });
    assert.ok(!subStillFree || subStillFree.planCode === "free");

    // 3. Valid payment.captured webhook -> 200, activates Silver and issues 1 invoice
    const captureBody = JSON.stringify({
      event: "payment.captured",
      created_at: 1735000010,
      payload: {
        payment: {
          entity: {
            id: "pay_webhook_silver_1",
            order_id: orderData.orderId,
            amount: orderData.amountPaise,
            currency: "INR",
          },
        },
      },
    });

    const captureRes = await fetch(`${baseUrl}/api/v1/subscriptions/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signTestRazorpayWebhook(captureBody),
        "x-razorpay-event-id": "evt_capture_silver_1",
      },
      body: captureBody,
    });
    const captureJson = await captureRes.json();
    assert.equal(captureRes.status, 200);
    assert.equal(captureJson.data.processed, true);

    const activeSub = await UserSubscription.findOne({ userId: learnerId });
    assert.equal(activeSub.planCode, "silver");

    // 4. Replay exact same webhook event -> 200 duplicate:true without duplicate invoice
    const replayRes = await fetch(`${baseUrl}/api/v1/subscriptions/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signTestRazorpayWebhook(captureBody),
        "x-razorpay-event-id": "evt_capture_silver_1",
      },
      body: captureBody,
    });
    const replayJson = await replayRes.json();
    assert.equal(replayRes.status, 200);
    assert.equal(replayJson.data.duplicate, true);
    assert.equal(await Invoice.countDocuments({ userId: learnerId }), 1);

    // 5. Out-of-order /checkout/verify after webhook capture returns alreadyProcessed:true idempotently
    const postWebhookVerify = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: orderData.orderId,
        razorpayPaymentId: "pay_webhook_silver_1",
        razorpaySignature: signTestRazorpayPayment(orderData.orderId, "pay_webhook_silver_1"),
      }),
    });
    const postVerifyJson = await postWebhookVerify.json();
    assert.equal(postWebhookVerify.status, 200);
    assert.equal(postVerifyJson.data.alreadyProcessed, true);
    assert.equal(await Invoice.countDocuments({ userId: learnerId }), 1);

    // 6. Late out-of-order payment.failed webhook cannot downgrade a PAID transaction
    const lateFailBody = JSON.stringify({
      event: "payment.failed",
      created_at: 1735000020,
      payload: {
        payment: {
          entity: {
            id: "pay_webhook_silver_1",
            order_id: orderData.orderId,
            error_description: "Delayed bank timeout",
          },
        },
      },
    });
    const lateFailRes = await fetch(`${baseUrl}/api/v1/subscriptions/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signTestRazorpayWebhook(lateFailBody),
        "x-razorpay-event-id": "evt_late_fail_1",
      },
      body: lateFailBody,
    });
    assert.equal(lateFailRes.status, 200);

    const txAfterLateFail = await PaymentTransaction.findOne({ razorpayOrderId: orderData.orderId });
    assert.equal(txAfterLateFail.status, "paid");
    const subAfterLateFail = await UserSubscription.findOne({ userId: learnerId });
    assert.equal(subAfterLateFail.planCode, "silver");

    // 7. Reusing same razorpayPaymentId against a second user's order -> 409 conflict
    const secondUser = await registerVerifiedUser("attacker-learner@example.com");
    const secondOrderRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secondUser.accessToken}`,
      },
      body: JSON.stringify({ planCode: "silver" }),
    });
    const secondOrder = (await secondOrderRes.json()).data;

    const reuseRes = await fetch(`${baseUrl}/api/v1/subscriptions/checkout/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secondUser.accessToken}`,
      },
      body: JSON.stringify({
        razorpayOrderId: secondOrder.orderId,
        razorpayPaymentId: "pay_webhook_silver_1",
        razorpaySignature: signTestRazorpayPayment(secondOrder.orderId, "pay_webhook_silver_1"),
      }),
    });
    assert.equal(reuseRes.status, 409);
  });
});
