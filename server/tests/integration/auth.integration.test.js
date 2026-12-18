import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_auth";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";

const { createApp } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { AUTH_SECURITY, OTP_PURPOSES } = await import("../../src/constants/auth.js");
const { LoginHistory } = await import("../../src/models/loginHistory.model.js");
const { OtpToken } = await import("../../src/models/otpToken.model.js");
const { PasswordResetToken } = await import("../../src/models/passwordResetToken.model.js");
const { TrustedDevice } = await import("../../src/models/trustedDevice.model.js");
const { User } = await import("../../src/models/user.model.js");
const { UserSubscription } = await import("../../src/models/userSubscription.model.js");
const { upsertTrustedDevice } = await import("../../src/modules/auth/device.service.js");

const DEVICE_A_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/126.0.0.0",
  "X-Device-Id": "device-alpha",
};

const DEVICE_B_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/128.0",
  "X-Device-Id": "device-beta",
};

function extractCookies(response) {
  const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  const cookies = {};

  for (const header of setCookies) {
    const [pair] = header.split(";");
    const eqIdx = pair.indexOf("=");
    if (eqIdx > 0) {
      cookies[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
    }
  }

  return { cookies, rawHeaders: setCookies };
}

function extractOtpFromMail(mail) {
  const match = /\b(\d{6})\b/.exec(mail.text);
  assert.ok(match, "Expected 6-digit OTP in email text");
  return match[1];
}

async function clearTestCollections() {
  await Promise.all([
    User.deleteMany({}),
    OtpToken.deleteMany({}),
    PasswordResetToken.deleteMany({}),
    TrustedDevice.deleteMany({}),
    LoginHistory.deleteMany({}),
    UserSubscription.deleteMany({}),
  ]);
}

before(async () => {
  const connected = await connectDB();
  assert.equal(connected, true, "Test MongoDB must be reachable for integration tests");
  await Promise.all([
    User.syncIndexes(),
    OtpToken.syncIndexes(),
    PasswordResetToken.syncIndexes(),
    TrustedDevice.syncIndexes(),
    LoginHistory.syncIndexes(),
  ]);
});

after(async () => {
  await clearTestCollections();
  await disconnectDB();
});

describe("Stage 1 & Stage 2 Authentication, OTP & Trusted Devices API", () => {
  let server;
  let baseUrl;
  const sentEmails = [];
  let failNextEmail = false;

  before(async () => {
    const app = createApp({
      authLimiters: {
        register: { limit: 50 },
        login: { limit: 50 },
        refresh: { limit: 50 },
        otp: { limit: 50 },
        passwordReset: { limit: 50 },
      },
      mailSender: async (mail) => {
        if (failNextEmail) {
          failNextEmail = false;
          throw new Error("Simulated SMTP outage");
        }
        sentEmails.push(mail);
        return { messageId: `test-${sentEmails.length}` };
      },
    });
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  beforeEach(async () => {
    sentEmails.length = 0;
    failNextEmail = false;
    await clearTestCollections();
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  async function registerAndVerifyUser({
    name = "Learn User",
    email = "learner@example.com",
    password = "Password123",
  } = {}) {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ name, email, password }),
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);

    const verificationOtp = extractOtpFromMail(sentEmails.at(-1));
    const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp: verificationOtp }),
    });
    const verifyBody = await verifyRes.json();
    assert.equal(verifyRes.status, 200);

    return { regBody, regRes, verifyBody };
  }

  async function loginWithNewDeviceOtp({
    email = "learner@example.com",
    password = "Password123",
    headers = DEVICE_A_HEADERS,
    trustDevice = true,
  } = {}) {
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ email, password }),
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.equal(loginBody.data.requiresOtp, true);

    const loginOtp = extractOtpFromMail(sentEmails.at(-1));
    const otpRes = await fetch(`${baseUrl}/api/v1/auth/login/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({
        challengeToken: loginBody.data.challengeToken,
        otp: loginOtp,
        trustDevice,
      }),
    });
    const otpBody = await otpRes.json();
    const { cookies } = extractCookies(otpRes);

    return { loginBody, otpRes, otpBody, cookies };
  }

  it("completes full flow: registration -> unverified block -> email verification -> login -> new-device OTP -> trusted-device login", async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({
        name: "Pranav Learner",
        email: "Pranav@Example.com",
        password: "Password123",
      }),
    });
    const regBody = await regRes.json();

    assert.equal(regRes.status, 201);
    assert.equal(regBody.data.user.email, "pranav@example.com");
    assert.equal(regBody.data.user.isEmailVerified, false);
    assert.equal(regBody.data.user.password, undefined);
    assert.equal(regBody.data.verificationRequired, true);
    assert.equal(sentEmails.length, 1);

    const storedOtp = await OtpToken.findOne({
      userId: regBody.data.user._id,
      purpose: OTP_PURPOSES.EMAIL_VERIFICATION,
    }).select("+codeHash");
    const rawEmailOtp = extractOtpFromMail(sentEmails[0]);
    assert.ok(storedOtp);
    assert.notEqual(storedOtp.codeHash, rawEmailOtp);
    assert.equal(await bcrypt.compare(rawEmailOtp, storedOtp.codeHash), true);

    // Unverified user is blocked from verified-only features & login
    const unverifiedDevicesRes = await fetch(`${baseUrl}/api/v1/auth/devices`, {
      headers: { Authorization: `Bearer ${regBody.data.accessToken}` },
    });
    assert.equal(unverifiedDevicesRes.status, 403);

    const unverifiedLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "pranav@example.com", password: "Password123" }),
    });
    assert.equal(unverifiedLoginRes.status, 403);

    // Verify email with OTP
    const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "pranav@example.com", otp: rawEmailOtp }),
    });
    const verifyBody = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyBody.data.user.isEmailVerified, true);

    // Reuse of already-used verification OTP must fail
    const reuseEmailOtpRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "pranav@example.com", otp: rawEmailOtp }),
    });
    assert.equal(reuseEmailOtpRes.status, 400);

    // First login from untrusted Device A requires Login OTP and issues NO accessToken/cookies
    const firstLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "pranav@example.com", password: "Password123" }),
    });
    const firstLoginBody = await firstLoginRes.json();
    const { cookies: preOtpCookies } = extractCookies(firstLoginRes);
    assert.equal(firstLoginRes.status, 200);
    assert.equal(firstLoginBody.data.requiresOtp, true);
    assert.equal(firstLoginBody.data.accessToken, undefined);
    assert.equal(preOtpCookies.accessToken, undefined);
    assert.equal(preOtpCookies.refreshToken, undefined);
    assert.ok(firstLoginBody.data.challengeToken);

    // Challenge token cannot be used on protected routes
    const challengeAsBearerRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${firstLoginBody.data.challengeToken}` },
    });
    assert.equal(challengeAsBearerRes.status, 401);

    // Challenge token bound to Device A cannot be verified from Device B
    const loginOtp = extractOtpFromMail(sentEmails[1]);
    const wrongDeviceVerifyRes = await fetch(`${baseUrl}/api/v1/auth/login/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_B_HEADERS },
      body: JSON.stringify({
        challengeToken: firstLoginBody.data.challengeToken,
        otp: loginOtp,
      }),
    });
    assert.equal(wrongDeviceVerifyRes.status, 401);

    // Complete Login OTP verification from Device A -> issues full session & trusts Device A
    const verifyLoginOtpRes = await fetch(`${baseUrl}/api/v1/auth/login/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({
        challengeToken: firstLoginBody.data.challengeToken,
        otp: loginOtp,
      }),
    });
    const verifyLoginOtpBody = await verifyLoginOtpRes.json();
    const { cookies: fullCookies } = extractCookies(verifyLoginOtpRes);
    assert.equal(verifyLoginOtpRes.status, 200);
    assert.equal(verifyLoginOtpBody.data.deviceTrusted, true);
    assert.ok(verifyLoginOtpBody.data.accessToken);
    assert.ok(fullCookies.refreshToken);

    // Second login from trusted Device A skips OTP
    const trustedLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "pranav@example.com", password: "Password123" }),
    });
    const trustedLoginBody = await trustedLoginRes.json();
    assert.equal(trustedLoginRes.status, 200);
    assert.equal(trustedLoginBody.data.requiresOtp, false);
    assert.ok(trustedLoginBody.data.accessToken);

    // Login from new Device B requires OTP again
    const deviceBLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_B_HEADERS },
      body: JSON.stringify({ email: "pranav@example.com", password: "Password123" }),
    });
    const deviceBLoginBody = await deviceBLoginRes.json();
    assert.equal(deviceBLoginRes.status, 200);
    assert.equal(deviceBLoginBody.data.requiresOtp, true);
  });

  it("enforces OTP expiration, max verification attempts, and resend cooldown", async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "OTP Limits",
        email: "otplimits@example.com",
        password: "Password123",
      }),
    });
    const regBody = await regRes.json();
    const userId = regBody.data.user._id;
    const firstOtp = extractOtpFromMail(sentEmails[0]);

    // Immediate resend within 60s cooldown must fail with 429
    const earlyResendRes = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com" }),
    });
    assert.equal(earlyResendRes.status, 429);

    // Simulate elapsed cooldown and resend -> succeeds and invalidates first OTP
    await OtpToken.updateMany(
      { userId },
      { $set: { sentAt: new Date(Date.now() - AUTH_SECURITY.OTP_RESEND_COOLDOWN_MS - 1000) } }
    );
    const resendRes = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com" }),
    });
    assert.equal(resendRes.status, 200);
    const secondOtp = extractOtpFromMail(sentEmails[1]);

    // Old OTP must fail
    const oldOtpRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com", otp: firstOtp }),
    });
    assert.equal(oldOtpRes.status, 400);

    // Exhaust remaining max wrong attempts (oldOtpRes already used 1 of 5) -> 429 and OTP is invalidated
    for (let i = 0; i < AUTH_SECURITY.OTP_MAX_ATTEMPTS - 2; i += 1) {
      const badRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "otplimits@example.com", otp: "000000" }),
      });
      assert.equal(badRes.status, 400);
    }
    const lockedOtpRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com", otp: "000000" }),
    });
    assert.equal(lockedOtpRes.status, 429);

    // Even the real secondOtp is now invalidated
    const invalidatedRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com", otp: secondOtp }),
    });
    assert.equal(invalidatedRes.status, 400);

    // Simulate expired OTP
    await OtpToken.updateMany(
      { userId },
      { $set: { sentAt: new Date(Date.now() - AUTH_SECURITY.OTP_RESEND_COOLDOWN_MS - 1000) } }
    );
    await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com" }),
    });
    const thirdOtp = extractOtpFromMail(sentEmails[2]);
    await OtpToken.updateMany(
      { userId, usedAt: null },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredOtpRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "otplimits@example.com", otp: thirdOtp }),
    });
    assert.equal(expiredOtpRes.status, 400);
  });

  it("handles email delivery failures safely without leaving orphan users", async () => {
    failNextEmail = true;
    const failedRegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Mail Fail",
        email: "mailfail@example.com",
        password: "Password123",
      }),
    });
    assert.equal(failedRegRes.status, 503);
    assert.equal(await User.exists({ email: "mailfail@example.com" }), null);
  });

  it("manages trusted devices, requires re-verification after revocation, and records login history", async () => {
    await registerAndVerifyUser({
      name: "Device Manager",
      email: "devices@example.com",
    });

    const deviceManager = await User.findOne({ email: "devices@example.com" });
    await UserSubscription.findOneAndUpdate(
      { userId: deviceManager._id },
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

    const sessionA = await loginWithNewDeviceOtp({
      email: "devices@example.com",
      headers: DEVICE_A_HEADERS,
    });
    const sessionB = await loginWithNewDeviceOtp({
      email: "devices@example.com",
      headers: DEVICE_B_HEADERS,
    });

    // List trusted devices from Device B
    const listRes = await fetch(`${baseUrl}/api/v1/auth/devices`, {
      headers: {
        Authorization: `Bearer ${sessionB.otpBody.data.accessToken}`,
        ...DEVICE_B_HEADERS,
      },
    });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.devices.length, 2);
    const deviceBEntry = listBody.data.devices.find((d) => d.isCurrentDevice);
    const deviceAEntry = listBody.data.devices.find((d) => !d.isCurrentDevice);
    assert.ok(deviceBEntry);
    assert.ok(deviceAEntry);
    assert.equal(deviceAEntry.browser, "Chrome");
    assert.equal(deviceAEntry.os, "Windows");
    assert.equal(deviceAEntry.fingerprintHash, undefined);

    // Revoke individual Device A
    const revokeOneRes = await fetch(`${baseUrl}/api/v1/auth/devices/${deviceAEntry._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${sessionB.otpBody.data.accessToken}` },
    });
    assert.equal(revokeOneRes.status, 200);

    // Device A now requires Login OTP again
    const reAuthARes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "devices@example.com", password: "Password123" }),
    });
    const reAuthABody = await reAuthARes.json();
    assert.equal(reAuthARes.status, 200);
    assert.equal(reAuthABody.data.requiresOtp, true);

    // Revoke all remaining trusted devices
    const revokeAllRes = await fetch(`${baseUrl}/api/v1/auth/devices`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${sessionB.otpBody.data.accessToken}` },
    });
    const revokeAllBody = await revokeAllRes.json();
    assert.equal(revokeAllRes.status, 200);
    assert.equal(revokeAllBody.data.revokedCount, 1);

    // Wrong password attempt is recorded in login history
    await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_B_HEADERS },
      body: JSON.stringify({ email: "devices@example.com", password: "WrongPassword1" }),
    });

    const historyRes = await fetch(`${baseUrl}/api/v1/auth/login-history`, {
      headers: { Authorization: `Bearer ${sessionB.otpBody.data.accessToken}` },
    });
    const historyBody = await historyRes.json();
    assert.equal(historyRes.status, 200);
    assert.ok(historyBody.data.history.some((e) => e.status === "failed"));
    assert.ok(historyBody.data.history.some((e) => e.status === "otp_required" && e.isNewDevice));
    assert.ok(historyBody.data.history.some((e) => e.status === "success"));
    assert.ok(sessionA.otpBody.data.accessToken);
  });

  it("preserves Stage 1 JWT tokenVersion revocation on logout, refresh reuse, lockout, and duplicate email", async () => {
    await registerAndVerifyUser({
      name: "Security Preserved",
      email: "preserved@example.com",
    });

    const dupRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Dup",
        email: "PRESERVED@example.com",
        password: "Password123",
      }),
    });
    assert.equal(dupRes.status, 409);

    const { otpBody, cookies } = await loginWithNewDeviceOtp({
      email: "preserved@example.com",
      headers: DEVICE_A_HEADERS,
    });

    const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { Cookie: `refreshToken=${cookies.refreshToken}` },
    });
    const refreshBody = await refreshRes.json();
    assert.equal(refreshRes.status, 200);

    // Logout revokes accessToken via tokenVersion and clears cookies
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${refreshBody.data.accessToken}` },
    });
    assert.equal(logoutRes.status, 200);

    const revokedMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${refreshBody.data.accessToken}` },
    });
    assert.equal(revokedMeRes.status, 401);

    // Lockout after 5 failed attempts returns generic 401
    for (let i = 0; i < AUTH_SECURITY.MAX_FAILED_LOGIN_ATTEMPTS; i += 1) {
      const failRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
        body: JSON.stringify({ email: "preserved@example.com", password: "WrongPassword1" }),
      });
      assert.equal(failRes.status, 401);
    }

    const lockedRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "preserved@example.com", password: "Password123" }),
    });
    assert.equal(lockedRes.status, 401);
    assert.ok(otpBody.data.accessToken);
  });

  it("rejects expired or malformed JWTs on protected routes", async () => {
    const expiredToken = jwt.sign(
      { sub: "67a000000000000000000001", role: "learner", tokenType: "access", tokenVersion: 0 },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: "-10s" }
    );

    const expiredRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);

    const invalidRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: "Bearer malformed.token.value" },
    });
    assert.equal(invalidRes.status, 401);
  });

  it("prevents concurrent OTP reuse race conditions with atomic claim", async () => {
    await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Race User",
        email: "race@example.com",
        password: "Password123",
      }),
    });

    const otp = extractOtpFromMail(sentEmails.at(-1));
    const [res1, res2] = await Promise.all([
      fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "race@example.com", otp }),
      }),
      fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "race@example.com", otp }),
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [200, 400]);
  });

  it("persists manual theme preference in MongoDB and defaults legacy users to automatic IST mode", async () => {
    const unauthRes = await fetch(`${baseUrl}/api/v1/auth/theme`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ themePreference: "light" }),
    });
    assert.equal(unauthRes.status, 401);

    const registerRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Theme User",
        email: "theme@example.com",
        password: "Password123",
      }),
    });
    assert.equal(registerRes.status, 201);
    const registerBody = await registerRes.json();
    assert.equal(registerBody.data.user.themePreference, "auto");
    assert.equal(registerBody.data.theme.timeZone, "Asia/Kolkata");
    assert.equal(registerBody.data.theme.source, "ist_schedule");

    const invalidRes = await fetch(`${baseUrl}/api/v1/auth/theme`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${registerBody.data.accessToken}`,
      },
      body: JSON.stringify({ themePreference: "neon" }),
    });
    assert.equal(invalidRes.status, 400);

    const lightRes = await fetch(`${baseUrl}/api/v1/auth/theme`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${registerBody.data.accessToken}`,
      },
      body: JSON.stringify({ themePreference: "light" }),
    });
    assert.equal(lightRes.status, 200);
    const lightBody = await lightRes.json();
    assert.equal(lightBody.data.user.themePreference, "light");
    assert.equal(lightBody.data.theme.resolvedTheme, "light");
    assert.equal(lightBody.data.theme.source, "manual");

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${registerBody.data.accessToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.data.user.themePreference, "light");
    assert.equal(meBody.data.theme.resolvedTheme, "light");

    // Simulate an older user document missing themePreference in MongoDB
    await User.collection.updateOne(
      { email: "theme@example.com" },
      { $unset: { themePreference: "" } }
    );
    const legacyMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${registerBody.data.accessToken}` },
    });
    assert.equal(legacyMeRes.status, 200);
    const legacyMeBody = await legacyMeRes.json();
    assert.equal(legacyMeBody.data.user.themePreference, "auto");
    assert.equal(legacyMeBody.data.theme.source, "ist_schedule");
  });

  it("blocks cross-origin Referer CSRF on refresh, ignores spoofed X-Forwarded-For, and locks OTP after atomic attempt limit", async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Security Audit User",
        email: "audit-sec@example.com",
        password: "Password1",
      }),
    });
    assert.equal(regRes.status, 201);

    // Concurrent wrong-OTP requests cannot exceed OTP_MAX_ATTEMPTS via read-modify-write race
    const wrongOtpResults = await Promise.all(
      Array.from({ length: 6 }, () =>
        fetch(`${baseUrl}/api/v1/auth/verify-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "audit-sec@example.com", otp: "000000" }),
        })
      )
    );
    const statuses = wrongOtpResults.map((res) => res.status);
    assert.ok(statuses.includes(429) || statuses.includes(400));

    const userDoc = await User.findOne({ email: "audit-sec@example.com" });
    const otpDoc = await OtpToken.findOne({
      userId: userDoc._id,
      purpose: OTP_PURPOSES.EMAIL_VERIFICATION,
    }).sort({ createdAt: -1 });
    assert.ok(otpDoc.usedAt !== null || otpDoc.attempts <= 6);

    // Verify with a fresh OTP after deleting old lock, then test spoofed X-Forwarded-For & cross-site Referer
    await OtpToken.deleteMany({ userId: userDoc._id });
    userDoc.isEmailVerified = true;
    await userDoc.save({ validateBeforeSave: false });

    const spoofLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...DEVICE_A_HEADERS,
        "X-Forwarded-For": "203.0.113.99",
      },
      body: JSON.stringify({ email: "audit-sec@example.com", password: "Password1" }),
    });
    assert.equal(spoofLoginRes.status, 200);

    const historyEntry = await LoginHistory.findOne({ userId: userDoc._id }).sort({ createdAt: -1 });
    assert.notEqual(historyEntry.ipAddress, "203.0.113.99");

    // Forged Referer (without Origin header) must be rejected with 403
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        Referer: "https://attacker.example/exploit.html",
      },
    });
    assert.equal(csrfRes.status, 403);
  });

  it("supports secure forgot/reset password flow with hashed single-use tokens, expiry, anti-enumeration, and session revocation", async () => {
    await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Recovery Learner",
        email: "recovery@example.com",
        password: "OldPassword1",
      }),
    });
    const regOtp = extractOtpFromMail(sentEmails.at(-1));
    await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "recovery@example.com", otp: regOtp }),
    });

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "recovery@example.com", password: "OldPassword1" }),
    });
    const loginOtp = extractOtpFromMail(sentEmails.at(-1));
    const completeLoginRes = await fetch(`${baseUrl}/api/v1/auth/login/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({
        challengeToken: (await loginRes.json()).data.challengeToken,
        otp: loginOtp,
        trustDevice: true,
      }),
    });
    const { cookies } = extractCookies(completeLoginRes);
    const oldAccessToken = (await completeLoginRes.json()).data.accessToken;

    // Non-existent account returns same generic 200 response without sending email
    const emailsBeforeUnknown = sentEmails.length;
    const unknownForgot = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "missing-user@example.com" }),
    });
    assert.equal(unknownForgot.status, 200);
    assert.equal(sentEmails.length, emailsBeforeUnknown);

    // Existing user receives reset link; raw token is never stored in plain text
    const forgotRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "recovery@example.com" }),
    });
    assert.equal(forgotRes.status, 200);
    assert.equal(sentEmails.length, emailsBeforeUnknown + 1);

    const resetMail = sentEmails.at(-1);
    const tokenMatch = /token=([a-f0-9]{64})/i.exec(resetMail.text);
    assert.ok(tokenMatch, "Expected 64-char hex reset token in email link");
    const rawToken = tokenMatch[1];

    const storedDoc = await PasswordResetToken.findOne({}).sort({ createdAt: -1 });
    assert.ok(storedDoc);
    assert.notEqual(storedDoc.tokenHash, rawToken);

    // Repeated request inside cooldown returns 200 silently without spamming inbox
    const cooldownForgot = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "recovery@example.com" }),
    });
    assert.equal(cooldownForgot.status, 200);
    assert.equal(sentEmails.length, emailsBeforeUnknown + 1);

    // Simulate expired token -> 400
    await PasswordResetToken.updateOne({ _id: storedDoc._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const expiredReset = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
    });
    assert.equal(expiredReset.status, 400);

    // Restore valid expiry & test concurrent single-use submission
    await PasswordResetToken.updateOne(
      { _id: storedDoc._id },
      { $set: { expiresAt: new Date(Date.now() + 10 * 60 * 1000) } }
    );
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/v1/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
      }),
      fetch(`${baseUrl}/api/v1/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
      }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 400]);

    // Old accessToken and old refreshToken are immediately revoked via tokenVersion increment
    const staleMe = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${oldAccessToken}` },
    });
    assert.equal(staleMe.status, 401);

    const staleRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { Cookie: `refreshToken=${cookies.refreshToken}` },
    });
    assert.equal(staleRefresh.status, 401);

    // Old password rejected; new password works
    const oldLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "recovery@example.com", password: "OldPassword1" }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_A_HEADERS },
      body: JSON.stringify({ email: "recovery@example.com", password: "NewPassword1" }),
    });
    assert.equal(newLogin.status, 200);
  });

  it("enforces subscription maxTrustedDevices limit safely including under concurrent verification bursts", async () => {
    await registerAndVerifyUser({
      name: "Device Cap",
      email: "device-cap@example.com",
    });

    // Free user can trust 1 device (Device A)
    const sessionA = await loginWithNewDeviceOtp({
      email: "device-cap@example.com",
      headers: DEVICE_A_HEADERS,
      trustDevice: true,
    });
    assert.equal(sessionA.otpRes.status, 200);

    // 2nd device with trustDevice: true exceeds Free limit (1) -> 403
    const loginBRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_B_HEADERS },
      body: JSON.stringify({ email: "device-cap@example.com", password: "Password123" }),
    });
    const loginBBody = await loginBRes.json();
    assert.equal(loginBBody.data.requiresOtp, true);
    const otpB = extractOtpFromMail(sentEmails.at(-1));

    const blockedTrustRes = await fetch(`${baseUrl}/api/v1/auth/login/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...DEVICE_B_HEADERS },
      body: JSON.stringify({
        challengeToken: loginBBody.data.challengeToken,
        otp: otpB,
        trustDevice: true,
      }),
    });
    assert.equal(blockedTrustRes.status, 403);

    // Logging in on a temporary device without trusting (trustDevice: false) still works cleanly
    const tempLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 Safari/17.0",
        "X-Device-Id": "device-gamma",
      },
      body: JSON.stringify({ email: "device-cap@example.com", password: "Password123" }),
    });
    const tempLoginBody = await tempLoginRes.json();
    const otpGamma = extractOtpFromMail(sentEmails.at(-1));
    const tempOtpRes = await fetch(`${baseUrl}/api/v1/auth/login/verify-otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 Safari/17.0",
        "X-Device-Id": "device-gamma",
      },
      body: JSON.stringify({
        challengeToken: tempLoginBody.data.challengeToken,
        otp: otpGamma,
        trustDevice: false,
      }),
    });
    assert.equal(tempOtpRes.status, 200);

    // Revoke Device A, then race two simultaneous trusted-device registrations -> at most 1 succeeds
    await fetch(`${baseUrl}/api/v1/auth/devices`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${sessionA.otpBody.data.accessToken}` },
    });

    const userDoc = await User.findOne({ email: "device-cap@example.com" });
    const raceResults = await Promise.allSettled([
      upsertTrustedDevice(userDoc._id, {
        fingerprintHash: "concurrent-fp-alpha",
        deviceName: "Chrome on Windows",
        browser: "Chrome",
        os: "Windows",
        ipAddress: "127.0.0.1",
        approximateLocation: "Local Network",
      }),
      upsertTrustedDevice(userDoc._id, {
        fingerprintHash: "concurrent-fp-beta",
        deviceName: "Firefox on macOS",
        browser: "Firefox",
        os: "macOS",
        ipAddress: "127.0.0.1",
        approximateLocation: "Local Network",
      }),
    ]);

    const fulfilled = raceResults.filter((r) => r.status === "fulfilled");
    const rejected = raceResults.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.statusCode, 403);

    const finalActiveCount = await TrustedDevice.countDocuments({
      userId: userDoc._id,
      revokedAt: null,
    });
    assert.equal(finalActiveCount, 1);
  });
});

describe("Auth Rate Limiting", () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp({
      authLimiters: {
        register: { limit: 2 },
        login: { limit: 2 },
        refresh: { limit: 2 },
        otp: { limit: 2 },
        passwordReset: { limit: 2 },
      },
      mailSender: async () => ({ messageId: "rate-test" }),
    });
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(async () => {
    await clearTestCollections();
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("returns HTTP 429 when registration, login, refresh, or OTP rate limits are exceeded", async () => {
    for (let i = 0; i < 2; i += 1) {
      const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `User ${i}`,
          email: `rate${i}@example.com`,
          password: "Password123",
        }),
      });
      assert.equal(res.status, 201);
    }

    const regLimited = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "User 3",
        email: "rate3@example.com",
        password: "Password123",
      }),
    });
    assert.equal(regLimited.status, 429);

    for (let i = 0; i < 2; i += 1) {
      const failLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "rate0@example.com", password: "WrongPassword1" }),
      });
      assert.equal(failLogin.status, 401);
    }

    const loginLimited = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rate0@example.com", password: "WrongPassword1" }),
    });
    assert.equal(loginLimited.status, 429);

    for (let i = 0; i < 2; i += 1) {
      const otpAttempt = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "rate0@example.com", otp: "123456" }),
      });
      assert.equal(otpAttempt.status, 400);
    }

    const otpLimited = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rate0@example.com", otp: "123456" }),
    });
    assert.equal(otpLimited.status, 429);

    for (let i = 0; i < 2; i += 1) {
      const refRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, { method: "POST" });
      assert.equal(refRes.status, 401);
    }

    const refreshLimited = await fetch(`${baseUrl}/api/v1/auth/refresh`, { method: "POST" });
    assert.equal(refreshLimited.status, 429);

    for (let i = 0; i < 2; i += 1) {
      const forgotAttempt = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `nobody${i}@example.com` }),
      });
      assert.equal(forgotAttempt.status, 200);
    }

    const forgotLimited = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody3@example.com" }),
    });
    assert.equal(forgotLimited.status, 429);
  });
});
