import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/learnstream_test";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "test_refresh_secret_at_least_32_characters_long_2";

const { verifyTrustedOrigin } = await import("../../src/middlewares/auth.middleware.js");
const { createRazorpayService } = await import("../../src/services/razorpay.service.js");
const {
  buildObjectStorageKey,
  createMediaStorageService,
} = await import("../../src/services/storage.service.js");
const { ApiError } = await import("../../src/utils/ApiError.js");
const { extractRequestDevice } = await import("../../src/utils/device.js");

describe("Security audit regression unit tests", () => {
  it("verifyTrustedOrigin blocks untrusted Origin and untrusted Referer while allowing configured client origin", () => {
    const errors = [];
    verifyTrustedOrigin(
      { headers: { origin: "https://evil.example.com" } },
      {},
      (err) => errors.push(err ?? null)
    );
    verifyTrustedOrigin(
      { headers: { referer: "https://evil.example.com/attack.html" } },
      {},
      (err) => errors.push(err ?? null)
    );
    verifyTrustedOrigin(
      { headers: { referer: "http://localhost:5173/dashboard" } },
      {},
      (err) => errors.push(err ?? null)
    );

    assert.ok(errors[0] instanceof ApiError);
    assert.equal(errors[0].statusCode, 403);
    assert.ok(errors[1] instanceof ApiError);
    assert.equal(errors[1].statusCode, 403);
    assert.equal(errors[2], null);
  });

  it("extractRequestDevice ignores raw X-Forwarded-For spoofing when trust proxy is disabled", () => {
    const mockReq = {
      ip: "::ffff:127.0.0.1",
      get(header) {
        const headers = {
          "user-agent": "Mozilla/5.0 Chrome/126.0.0.0",
          "x-forwarded-for": "198.51.100.77",
        };
        return headers[header.toLowerCase()];
      },
    };

    const device = extractRequestDevice(mockReq);
    assert.equal(device.ipAddress, "127.0.0.1");
  });

  it("verifyWebhookSignature validates HMAC-SHA256 signatures and rejects missing secret or wrong signature", () => {
    const unconfigured = createRazorpayService({
      keyId: "rzp_test_demo",
      keySecret: "test_secret_1234567890",
      webhookSecret: "",
    });

    assert.throws(
      () => unconfigured.verifyWebhookSignature({ rawBody: "{}", signature: "abc" }),
      (err) => err instanceof ApiError && err.statusCode === 503
    );

    const secret = "webhook_test_secret_value_123456";
    const service = createRazorpayService({
      keyId: "rzp_test_demo",
      keySecret: "test_secret_1234567890",
      webhookSecret: secret,
    });

    const rawBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1" } } } });
    const validSig = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

    assert.equal(service.verifyWebhookSignature({ rawBody, signature: validSig }), true);
    assert.equal(service.verifyWebhookSignature({ rawBody, signature: "0".repeat(validSig.length) }), false);
    assert.equal(service.verifyWebhookSignature({ rawBody: `${rawBody} `, signature: validSig }), false);
  });

  it("media storage service preserves local asset resolution, blocks traversal, and supports S3 signer contract", async () => {
    const localStorage = createMediaStorageService({ provider: "local" });
    const status = localStorage.getProviderStatus();
    assert.equal(status.provider, "local");
    assert.equal(status.localFallbackAvailable, true);

    assert.throws(
      () => localStorage.resolveLocalAsset("videos", "../secret.mp4"),
      (err) => err instanceof ApiError && err.statusCode === 400
    );

    const resolvedLocal = await localStorage.resolveMediaDelivery({
      category: "videos",
      assetKey: "intro-sample.mp4",
    });
    assert.equal(resolvedLocal.mode, "local");
    assert.ok(resolvedLocal.filePath.endsWith("intro-sample.mp4"));

    const unconfiguredS3 = createMediaStorageService({ provider: "s3" });
    await assert.rejects(
      () => unconfiguredS3.resolveMediaDelivery({ category: "videos", assetKey: "intro-sample.mp4" }),
      (err) => err instanceof ApiError && err.statusCode === 503
    );

    assert.equal(
      buildObjectStorageKey("videos", "intro-sample.mp4", "courses"),
      "courses/videos/intro-sample.mp4"
    );

    const signedStorage = createMediaStorageService({
      provider: "s3",
      s3Bucket: "demo-bucket",
      s3Signer: {
        getSignedGetUrl: async ({ bucket, key }) => `https://${bucket}.s3.example/${key}?sig=ok`,
      },
    });
    const delivered = await signedStorage.resolveMediaDelivery({
      category: "videos",
      assetKey: "intro-sample.mp4",
    });
    assert.equal(delivered.mode, "signed_url");
    assert.ok(delivered.url.includes("learnstream-media/videos/intro-sample.mp4"));
  });
});
