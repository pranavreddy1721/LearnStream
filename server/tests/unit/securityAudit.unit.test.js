import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Readable } from "node:stream";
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
const { buildIceServersConfig } = await import(
  "../../src/modules/meetings/meeting.service.js"
);
const { extractCommentLocation } = await import(
  "../../src/modules/comments/moderation.utils.js"
);
const { deriveApproximateLocation, extractRequestDevice } = await import(
  "../../src/utils/device.js"
);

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

  it("supports mocked R2/S3 upload, exists, stream range 206, subtitle text, and delete operations", async () => {
    const store = new Map();
    const sentCommands = [];
    const mockS3Client = {
      async send(command) {
        const name = command.constructor.name;
        sentCommands.push(name);
        const key = command.input.Key;

        if (name === "PutObjectCommand") {
          const buf = Buffer.isBuffer(command.input.Body)
            ? command.input.Body
            : Buffer.from(command.input.Body);
          store.set(key, { body: buf, contentType: command.input.ContentType });
          return { ETag: "\"mock\"" };
        }
        if (name === "HeadObjectCommand") {
          const item = store.get(key);
          if (!item) {
            const err = new Error("NotFound");
            err.name = "NotFound";
            err.$metadata = { httpStatusCode: 404 };
            throw err;
          }
          return { ContentLength: item.body.length, ContentType: item.contentType };
        }
        if (name === "GetObjectCommand") {
          const item = store.get(key);
          if (!item) {
            const err = new Error("NoSuchKey");
            err.name = "NoSuchKey";
            err.$metadata = { httpStatusCode: 404 };
            throw err;
          }
          if (command.input.Range) {
            const match = /^bytes=(\d+)-(\d+)$/.exec(command.input.Range);
            const slice = item.body.subarray(Number(match[1]), Number(match[2]) + 1);
            return { Body: Readable.from(slice) };
          }
          return { Body: Readable.from(item.body) };
        }
        if (name === "DeleteObjectCommand") {
          store.delete(key);
          return {};
        }
        throw new Error(`Unexpected S3 command: ${name}`);
      },
    };

    const r2Storage = createMediaStorageService({
      provider: "r2",
      s3Bucket: "learnstream-r2",
      s3Region: "auto",
      s3Endpoint: "https://account.r2.cloudflarestorage.com",
      s3KeyPrefix: "course-assets",
      s3Client: mockS3Client,
    });

    assert.equal(r2Storage.getProviderStatus().provider, "s3");
    assert.equal(r2Storage.getProviderStatus().s3Configured, true);

    const payload = Buffer.from("0123456789ABCDEF");
    await r2Storage.uploadObject({
      category: "videos",
      assetKey: "demo.mp4",
      body: payload,
      contentType: "video/mp4",
    });
    assert.equal(await r2Storage.objectExists({ category: "videos", assetKey: "demo.mp4" }), true);

    const partial = await r2Storage.getObjectStream({
      category: "videos",
      assetKey: "demo.mp4",
      rangeHeader: "bytes=2-5",
    });
    assert.equal(partial.statusCode, 206);
    assert.equal(partial.headers["Content-Range"], "bytes 2-5/16");
    const chunks = [];
    for await (const chunk of partial.stream) {
      chunks.push(chunk);
    }
    assert.equal(Buffer.concat(chunks).toString("utf8"), "2345");

    await assert.rejects(
      () =>
        r2Storage.getObjectStream({
          category: "videos",
          assetKey: "demo.mp4",
          rangeHeader: "bytes=100-200",
        }),
      (err) => err instanceof ApiError && err.statusCode === 416
    );

    await r2Storage.uploadObject({
      category: "subtitles",
      assetKey: "demo-en.vtt",
      body: "WEBVTT\n\n00:00.000 --> 00:02.000\nHello",
    });
    const vtt = await r2Storage.readTextObject({ category: "subtitles", assetKey: "demo-en.vtt" });
    assert.ok(vtt.includes("WEBVTT"));

    await r2Storage.deleteObject({ category: "videos", assetKey: "demo.mp4" });
    assert.equal(await r2Storage.objectExists({ category: "videos", assetKey: "demo.mp4" }), false);
    assert.ok(sentCommands.includes("PutObjectCommand"));
    assert.ok(sentCommands.includes("GetObjectCommand"));
    assert.ok(sentCommands.includes("DeleteObjectCommand"));
  });

  it("ignores spoofed proxy geo headers unless trusted GEO_HEADER_PROVIDER matches", () => {
    const fakeReq = {
      get(name) {
        const map = {
          "x-vercel-ip-city": "SpoofedCity",
          "x-vercel-ip-country": "US",
          "cf-ipcountry": "IN",
        };
        return map[name.toLowerCase()];
      },
    };

    assert.equal(deriveApproximateLocation(fakeReq, "203.0.113.9", "none"), "Unavailable");
    assert.equal(extractCommentLocation(fakeReq, "none"), null);

    assert.equal(deriveApproximateLocation(fakeReq, "203.0.113.9", "vercel"), "SpoofedCity, US");
    assert.equal(extractCommentLocation(fakeReq, "vercel"), "SpoofedCity, US");

    assert.equal(deriveApproximateLocation(fakeReq, "203.0.113.9", "cloudflare"), "IN");
    assert.equal(extractCommentLocation(fakeReq, "cloudflare"), "IN");
  });

  it("mints time-limited HMAC TURN credentials without exposing TURN_SECRET", () => {
    const result = buildIceServersConfig("user123", {
      turnUrls: ["turn:turn.example.com:3478", "turns:turn.example.com:5349"],
      turnSecret: "super-secret-turn-key",
      turnCredentialTtlSeconds: 1800,
    });

    assert.equal(result.turnConfigured, true);
    assert.equal(result.ttlSeconds, 1800);
    const turnEntry = result.iceServers.find((entry) => Array.isArray(entry.urls));
    assert.ok(turnEntry);
    assert.ok(turnEntry.username.endsWith(":user123"));
    assert.ok(turnEntry.credential);
    assert.equal(JSON.stringify(result).includes("super-secret-turn-key"), false);
  });
});
