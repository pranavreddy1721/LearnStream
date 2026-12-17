import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/learnstream_test";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "test_refresh_secret_at_least_32_characters_long_2";

const { requireVerifiedEmail } = await import("../../src/middlewares/auth.middleware.js");
const { validate } = await import("../../src/middlewares/validate.middleware.js");
const { generateNumericOtp } = await import("../../src/modules/auth/otp.service.js");
const { ApiError } = await import("../../src/utils/ApiError.js");
const { extractRequestDevice } = await import("../../src/utils/device.js");
const {
  getAuthCookieOptions,
  hashToken,
  parseDurationToMs,
  signAccessToken,
  signLoginChallengeToken,
  signRefreshToken,
  timingSafeTokenMatch,
  verifyAccessToken,
  verifyLoginChallengeToken,
  verifyRefreshToken,
} = await import("../../src/utils/token.js");
const {
  loginSchema,
  registerSchema,
  verifyEmailSchema,
  verifyLoginOtpSchema,
} = await import("../../src/validators/auth.validator.js");

describe("Authentication unit utilities", () => {
  it("registerSchema normalizes email/name and enforces strong passwords", () => {
    const valid = registerSchema.safeParse({
      name: "  Alice Learner  ",
      email: "  Alice@Example.COM ",
      password: "Password1",
    });

    assert.equal(valid.success, true);
    assert.deepEqual(valid.data, {
      name: "Alice Learner",
      email: "alice@example.com",
      password: "Password1",
    });

    const weak = registerSchema.safeParse({
      name: "Alice",
      email: "alice@example.com",
      password: "weak",
    });
    assert.equal(weak.success, false);
  });

  it("OTP schemas require 6-digit numeric codes", () => {
    assert.equal(
      verifyEmailSchema.safeParse({ email: "a@b.com", otp: "123456" }).success,
      true
    );
    assert.equal(
      verifyEmailSchema.safeParse({ email: "a@b.com", otp: "12ab56" }).success,
      false
    );
    assert.equal(
      verifyLoginOtpSchema.safeParse({ challengeToken: "tok", otp: "654321" }).success,
      true
    );
  });

  it("validate middleware attaches parsed data or forwards 400 ApiError", () => {
    const middleware = validate(loginSchema);
    const req = { body: { email: " USER@Example.com ", password: "Password1" } };
    let forwardedError = null;

    middleware(req, {}, (err) => {
      forwardedError = err ?? null;
    });
    assert.equal(forwardedError, null);
    assert.equal(req.body.email, "user@example.com");

    const invalidReq = { body: { email: "not-an-email", password: "" } };
    middleware(invalidReq, {}, (err) => {
      forwardedError = err;
    });
    assert.ok(forwardedError instanceof ApiError);
    assert.equal(forwardedError.statusCode, 400);
    assert.ok(forwardedError.errors.length >= 2);
  });

  it("signs and verifies access, refresh, and login challenge tokens separately", () => {
    const mockUser = { _id: "67a000000000000000000001", role: "learner", tokenVersion: 3 };
    const accessToken = signAccessToken(mockUser);
    const refreshToken = signRefreshToken(mockUser);
    const challengeToken = signLoginChallengeToken(mockUser, "device-fp-1");

    const decodedAccess = verifyAccessToken(accessToken);
    assert.equal(decodedAccess.sub, mockUser._id);
    assert.equal(decodedAccess.role, "learner");
    assert.equal(decodedAccess.tokenVersion, 3);

    const decodedRefresh = verifyRefreshToken(refreshToken);
    assert.equal(decodedRefresh.sub, mockUser._id);
    assert.equal(decodedRefresh.tokenType, "refresh");
    assert.equal(decodedRefresh.tokenVersion, 3);

    const decodedChallenge = verifyLoginChallengeToken(challengeToken);
    assert.equal(decodedChallenge.sub, mockUser._id);
    assert.equal(decodedChallenge.deviceFingerprint, "device-fp-1");

    assert.throws(() => verifyRefreshToken(accessToken));
    assert.throws(() => verifyAccessToken(refreshToken));
    assert.throws(() => verifyAccessToken(challengeToken));
    assert.throws(() => verifyLoginChallengeToken(accessToken));
  });

  it("hashes tokens and compares safely with timingSafeTokenMatch", () => {
    const raw = "sample-refresh-token";
    const hashed = hashToken(raw);

    assert.notEqual(hashed, raw);
    assert.equal(timingSafeTokenMatch(raw, hashed), true);
    assert.equal(timingSafeTokenMatch("wrong-token", hashed), false);
    assert.equal(timingSafeTokenMatch("", hashed), false);
  });

  it("parses duration strings and builds HttpOnly cookie options", () => {
    assert.equal(parseDurationToMs("15m", 0), 15 * 60 * 1000);
    assert.equal(parseDurationToMs("7d", 0), 7 * 24 * 60 * 60 * 1000);
    assert.equal(parseDurationToMs("invalid", 5000), 5000);

    const cookieOpts = getAuthCookieOptions("/api/v1/auth", 60000);
    assert.equal(cookieOpts.httpOnly, true);
    assert.equal(cookieOpts.path, "/api/v1/auth");
    assert.equal(cookieOpts.maxAge, 60000);
  });

  it("generates 6-digit numeric OTPs and parses request device metadata safely", () => {
    const otp = generateNumericOtp();
    assert.match(otp, /^\d{6}$/);

    const mockReq = {
      ip: "::ffff:127.0.0.1",
      get(header) {
        const headers = {
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
          "x-device-id": "dev-123",
        };
        return headers[header.toLowerCase()];
      },
    };

    const device = extractRequestDevice(mockReq);
    assert.equal(device.browser, "Chrome");
    assert.equal(device.os, "Windows");
    assert.equal(device.ipAddress, "127.0.0.1");
    assert.equal(device.approximateLocation, "Local Network");
    assert.equal(device.deviceName, "Chrome on Windows");
    assert.equal(device.fingerprintHash.length, 64);
  });

  it("requireVerifiedEmail blocks unverified users with 403", () => {
    let err = null;
    requireVerifiedEmail({ user: { isEmailVerified: false } }, {}, (e) => {
      err = e ?? null;
    });
    assert.ok(err instanceof ApiError);
    assert.equal(err.statusCode, 403);

    err = null;
    requireVerifiedEmail({ user: { isEmailVerified: true } }, {}, (e) => {
      err = e ?? null;
    });
    assert.equal(err, null);
  });
});
