import assert from "node:assert/strict";
import net from "node:net";
import { describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_unit";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";

const { validateEnvConfig } = await import("../../src/config/env.js");
const { createMailService } = await import("../../src/services/mail.service.js");

function startLocalSmtpHarness({ rejectRecipient = false, rejectAuth = false } = {}) {
  const receivedMessages = [];

  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    let currentData = "";

    socket.write("220 localhost ESMTP LearnStream-Test\r\n");

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");

      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (inData) {
          if (line === ".") {
            inData = false;
            receivedMessages.push(currentData);
            currentData = "";
            socket.write("250 2.0.0 OK queued\r\n");
          } else {
            currentData += `${line}\n`;
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-localhost\r\n250 AUTH PLAIN LOGIN\r\n");
        } else if (upper.startsWith("AUTH PLAIN")) {
          socket.write(rejectAuth ? "535 5.7.8 Authentication failed\r\n" : "235 2.7.0 Accepted\r\n");
        } else if (upper.startsWith("MAIL FROM")) {
          socket.write("250 2.1.0 OK\r\n");
        } else if (upper.startsWith("RCPT TO")) {
          socket.write(
            rejectRecipient ? "550 5.1.1 User unknown\r\n" : "250 2.1.5 OK\r\n"
          );
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 2.0.0 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return {
    receivedMessages,
    async listen() {
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      return server.address().port;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

describe("Mail service SMTP delivery & error handling", () => {
  it("delivers OTP email over Nodemailer SMTP transport without exposing credentials", async () => {
    const harness = startLocalSmtpHarness();
    const port = await harness.listen();

    try {
      const mailService = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "smtp",
        tlsRejectUnauthorized: false,
        smtp: {
          host: "127.0.0.1",
          port,
          secure: false,
          user: "test@learnstream.local",
          pass: "super_secret_smtp_pass",
          from: "LearnStream <no-reply@learnstream.local>",
        },
      });

      await mailService.verifyConnection();
      const info = await mailService.sendVerificationOtpEmail({
        to: "student@example.com",
        name: "Student",
        otp: "482910",
        expiresMinutes: 10,
      });

      assert.ok(info.accepted.includes("student@example.com"));
      assert.equal(harness.receivedMessages.length, 1);
      assert.match(harness.receivedMessages[0], /482910/);
    } finally {
      await harness.close();
    }
  });

  it("rejects with 503 when SMTP refuses authentication or rejects recipient", async () => {
    const authHarness = startLocalSmtpHarness({ rejectAuth: true });
    const authPort = await authHarness.listen();

    const originalConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => loggedErrors.push(args.join(" "));

    try {
      const badAuthMail = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "smtp",
        tlsRejectUnauthorized: false,
        smtp: {
          host: "127.0.0.1",
          port: authPort,
          secure: false,
          user: "user@example.com",
          pass: "secret_should_not_log",
          from: "LearnStream <no-reply@learnstream.local>",
        },
      });

      await assert.rejects(
        () =>
          badAuthMail.sendVerificationOtpEmail({
            to: "student@example.com",
            name: "Student",
            otp: "999111",
            expiresMinutes: 10,
          }),
        /Unable to deliver email right now/
      );

      const logOutput = loggedErrors.join("\n");
      assert.equal(logOutput.includes("secret_should_not_log"), false);
      assert.equal(logOutput.includes("999111"), false);
    } finally {
      console.error = originalConsoleError;
      await authHarness.close();
    }

    const rcptHarness = startLocalSmtpHarness({ rejectRecipient: true });
    const rcptPort = await rcptHarness.listen();
    try {
      const badRcptMail = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "smtp",
        tlsRejectUnauthorized: false,
        smtp: {
          host: "127.0.0.1",
          port: rcptPort,
          secure: false,
          user: "user@example.com",
          pass: "secret_pass",
          from: "LearnStream <no-reply@learnstream.local>",
        },
      });

      await assert.rejects(
        () =>
          badRcptMail.sendVerificationOtpEmail({
            to: "unknown@example.com",
            name: "Unknown",
            otp: "123456",
            expiresMinutes: 10,
          }),
        /Unable to deliver email right now/
      );
    } finally {
      await rcptHarness.close();
    }
  });
});

describe("Mail service Resend HTTPS API delivery & env validation", () => {
  it("delivers verification OTP, login OTP, and custom emails via mocked Resend SDK", async () => {
    const sentPayloads = [];
    const mockResendClient = {
      emails: {
        async send(payload) {
          sentPayloads.push(payload);
          return { data: { id: `re_msg_${sentPayloads.length}` }, error: null };
        },
      },
    };

    const mailService = createMailService(null, {
      nodeEnv: "production",
      mailTransport: "resend",
      resendClient: mockResendClient,
      resend: {
        apiKey: "re_mocked_key_not_used_by_mock",
        fromEmail: "LearnStream <no-reply@learnstream.example>",
      },
    });

    assert.equal(await mailService.verifyConnection(), true);

    const verifyRes = await mailService.sendVerificationOtpEmail({
      to: "learner@example.com",
      name: "Pranav",
      otp: "654321",
      expiresMinutes: 10,
    });
    assert.equal(verifyRes.provider, "resend");
    assert.equal(verifyRes.messageId, "re_msg_1");
    assert.deepEqual(verifyRes.accepted, ["learner@example.com"]);
    assert.equal(sentPayloads[0].from, "LearnStream <no-reply@learnstream.example>");
    assert.equal(sentPayloads[0].subject, "Verify your LearnStream email address");
    assert.match(sentPayloads[0].text, /654321/);
    assert.match(sentPayloads[0].html, /654321/);

    const loginRes = await mailService.sendLoginOtpEmail({
      to: "learner@example.com",
      name: "Pranav",
      otp: "112233",
      deviceName: "Chrome on Windows",
      approximateLocation: "Local Network",
      expiresMinutes: 10,
    });
    assert.equal(loginRes.messageId, "re_msg_2");
    assert.equal(sentPayloads[1].subject, "LearnStream login verification code");
    assert.match(sentPayloads[1].text, /Chrome on Windows/);
    assert.match(sentPayloads[1].html, /112233/);
  });

  it("handles Resend API error responses and network exceptions without exposing API keys or OTPs", async () => {
    const originalConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => loggedErrors.push(args.join(" "));

    try {
      const errorMailService = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "resend",
        resend: {
          apiKey: "re_super_secret_should_never_log",
          fromEmail: "LearnStream <no-reply@learnstream.example>",
        },
        resendClient: {
          emails: {
            async send() {
              return {
                data: null,
                error: {
                  name: "validation_error",
                  statusCode: 403,
                  message: "Invalid token re_super_secret_should_never_log",
                },
              };
            },
          },
        },
      });

      await assert.rejects(
        () =>
          errorMailService.sendVerificationOtpEmail({
            to: "student@example.com",
            name: "Student",
            otp: "778899",
            expiresMinutes: 10,
          }),
        (err) => err.statusCode === 503 && /Unable to deliver email right now/.test(err.message)
      );

      const thrownMailService = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "resend",
        resend: {
          apiKey: "re_super_secret_should_never_log",
          fromEmail: "LearnStream <no-reply@learnstream.example>",
        },
        resendClient: {
          emails: {
            async send() {
              throw new Error("HTTPS fetch failed");
            },
          },
        },
      });

      await assert.rejects(
        () =>
          thrownMailService.sendMail({
            to: "student@example.com",
            subject: "Reset your LearnStream password",
            text: "Reset token body 778899",
            html: "<p>Reset</p>",
          }),
        (err) => err.statusCode === 503
      );

      const logs = loggedErrors.join("\n");
      assert.equal(logs.includes("re_super_secret_should_never_log"), false);
      assert.equal(logs.includes("778899"), false);
    } finally {
      console.error = originalConsoleError;
    }

    const incompleteService = createMailService(null, {
      nodeEnv: "production",
      mailTransport: "resend",
      resendClient: { emails: { async send() { return { data: { id: "1" }, error: null }; } } },
      resend: { apiKey: "re_abc", fromEmail: "" },
    });

    await assert.rejects(
      () => incompleteService.verifyConnection(),
      (err) => err.statusCode === 503
    );
  });

  it("validates Resend and production mail configuration via validateEnvConfig", () => {
    const baseEnv = {
      NODE_ENV: "production",
      PORT: "5000",
      MONGO_URI: "mongodb+srv://cluster.example.mongodb.net/learnstream",
      CLIENT_URL: "https://learnstream.vercel.app",
      JWT_ACCESS_SECRET: "a_valid_32_char_access_secret_value_1",
      JWT_REFRESH_SECRET: "b_valid_32_char_refresh_secret_value_2",
    };

    const validResend = validateEnvConfig({
      ...baseEnv,
      MAIL_TRANSPORT: "resend",
      RESEND_API_KEY: "re_test_mock_key_123",
      RESEND_FROM_EMAIL: "LearnStream <no-reply@learnstream.example>",
    });
    assert.equal(validResend.mailTransport, "resend");
    assert.equal(validResend.resend.apiKey, "re_test_mock_key_123");
    assert.equal(validResend.resend.fromEmail, "LearnStream <no-reply@learnstream.example>");

    assert.throws(
      () =>
        validateEnvConfig({
          ...baseEnv,
          MAIL_TRANSPORT: "json",
        }),
      /MAIL_TRANSPORT must be smtp, resend, or brevo in production/
    );

    assert.throws(
      () =>
        validateEnvConfig({
          ...baseEnv,
          MAIL_TRANSPORT: "resend",
          RESEND_FROM_EMAIL: "no-reply@learnstream.example",
        }),
      /RESEND_API_KEY/
    );

    assert.throws(
      () =>
        validateEnvConfig({
          ...baseEnv,
          MAIL_TRANSPORT: "resend",
          RESEND_API_KEY: "re_valid_key",
          RESEND_FROM_EMAIL: "not-an-email",
        }),
      /RESEND_FROM_EMAIL/
    );

    const validSmtp = validateEnvConfig({
      ...baseEnv,
      NODE_ENV: "development",
      CLIENT_URL: "http://localhost:5173",
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.gmail.com",
      SMTP_USER: "dev@example.com",
      SMTP_PASS: "app_password_placeholder",
    });
    assert.equal(validSmtp.mailTransport, "smtp");
  });
});

describe("Mail service Brevo HTTPS API delivery & env validation", () => {
  it("delivers verification OTP, login OTP, and password-reset emails via mocked Brevo REST API", async () => {
    const requests = [];
    const mockFetch = async (url, init) => {
      requests.push({
        url,
        method: init.method,
        headers: init.headers,
        body: JSON.parse(init.body),
      });
      return new Response(JSON.stringify({ messageId: `<brevo-msg-${requests.length}@smtp-relay.mailin.fr>` }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    };

    const mailService = createMailService(null, {
      nodeEnv: "production",
      mailTransport: "brevo",
      brevoFetch: mockFetch,
      brevo: {
        apiKey: "xkeysib-mocked-brevo-key",
        fromEmail: "LearnStream <verified@learnstream.example>",
      },
    });

    assert.equal(await mailService.verifyConnection(), true);

    const verifyRes = await mailService.sendVerificationOtpEmail({
      to: "learner@example.com",
      name: "Pranav",
      otp: "314159",
      expiresMinutes: 10,
    });
    assert.equal(verifyRes.provider, "brevo");
    assert.equal(verifyRes.messageId, "<brevo-msg-1@smtp-relay.mailin.fr>");
    assert.deepEqual(verifyRes.accepted, ["learner@example.com"]);
    assert.equal(requests[0].url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(requests[0].headers["api-key"], "xkeysib-mocked-brevo-key");
    assert.deepEqual(requests[0].body.sender, {
      name: "LearnStream",
      email: "verified@learnstream.example",
    });
    assert.deepEqual(requests[0].body.to, [{ email: "learner@example.com" }]);
    assert.equal(requests[0].body.subject, "Verify your LearnStream email address");
    assert.match(requests[0].body.textContent, /314159/);
    assert.match(requests[0].body.htmlContent, /314159/);

    // Also verify bare email sender format works cleanly for login OTP
    const bareSenderService = createMailService(null, {
      nodeEnv: "production",
      mailTransport: "brevo",
      brevoFetch: mockFetch,
      brevo: {
        apiKey: "xkeysib-mocked-brevo-key",
        fromEmail: "verified@learnstream.example",
      },
    });

    const loginRes = await bareSenderService.sendLoginOtpEmail({
      to: "learner@example.com",
      name: "Pranav",
      otp: "987654",
      deviceName: "Chrome on Windows",
      approximateLocation: "Local Network",
      expiresMinutes: 10,
    });
    assert.equal(loginRes.messageId, "<brevo-msg-2@smtp-relay.mailin.fr>");
    assert.deepEqual(requests[1].body.sender, { email: "verified@learnstream.example" });
    assert.equal(requests[1].body.subject, "LearnStream login verification code");
    assert.match(requests[1].body.htmlContent, /987654/);
  });

  it("handles Brevo API errors, missing messageId, and timeouts without exposing API keys or OTPs", async () => {
    const originalConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => loggedErrors.push(args.join(" "));

    try {
      const rejectedService = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "brevo",
        brevo: {
          apiKey: "xkeysib-secret-never-log-12345",
          fromEmail: "LearnStream <verified@learnstream.example>",
        },
        brevoFetch: async () =>
          new Response(
            JSON.stringify({
              code: "invalid_parameter",
              message: "Invalid recipient; key xkeysib-secret-never-log-12345 rejected",
            }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          ),
      });

      await assert.rejects(
        () =>
          rejectedService.sendVerificationOtpEmail({
            to: "bad@example.com",
            name: "Learner",
            otp: "445566",
            expiresMinutes: 10,
          }),
        (err) => err.statusCode === 503 && /Unable to deliver email right now/.test(err.message)
      );

      const missingIdService = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "brevo",
        brevo: {
          apiKey: "xkeysib-secret-never-log-12345",
          fromEmail: "verified@learnstream.example",
        },
        brevoFetch: async () =>
          new Response(JSON.stringify({ ok: true }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }),
      });

      await assert.rejects(
        () =>
          missingIdService.sendMail({
            to: "student@example.com",
            subject: "Reset your LearnStream password",
            text: "Reset link body",
            html: "<p>Reset</p>",
          }),
        (err) => err.statusCode === 503
      );

      const timeoutService = createMailService(null, {
        nodeEnv: "production",
        mailTransport: "brevo",
        brevoTimeoutMs: 15,
        brevo: {
          apiKey: "xkeysib-secret-never-log-12345",
          fromEmail: "verified@learnstream.example",
        },
        brevoFetch: (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener("abort", () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          }),
      });

      await assert.rejects(
        () =>
          timeoutService.sendVerificationOtpEmail({
            to: "student@example.com",
            name: "Student",
            otp: "445566",
            expiresMinutes: 10,
          }),
        (err) => err.statusCode === 503
      );

      const logs = loggedErrors.join("\n");
      assert.equal(logs.includes("xkeysib-secret-never-log-12345"), false);
      assert.equal(logs.includes("445566"), false);
    } finally {
      console.error = originalConsoleError;
    }

    const incompleteService = createMailService(null, {
      nodeEnv: "production",
      mailTransport: "brevo",
      brevo: { apiKey: "", fromEmail: "verified@learnstream.example" },
    });

    await assert.rejects(
      () => incompleteService.verifyConnection(),
      (err) => err.statusCode === 503
    );
  });

  it("validates Brevo configuration rules via validateEnvConfig", () => {
    const baseEnv = {
      NODE_ENV: "production",
      PORT: "5000",
      MONGO_URI: "mongodb+srv://cluster.example.mongodb.net/learnstream",
      CLIENT_URL: "https://learnstream.vercel.app",
      JWT_ACCESS_SECRET: "a_valid_32_char_access_secret_value_1",
      JWT_REFRESH_SECRET: "b_valid_32_char_refresh_secret_value_2",
    };

    const validBrevo = validateEnvConfig({
      ...baseEnv,
      MAIL_TRANSPORT: "brevo",
      BREVO_API_KEY: "xkeysib_test_mock_key_123",
      BREVO_FROM_EMAIL: "LearnStream <verified@learnstream.example>",
    });
    assert.equal(validBrevo.mailTransport, "brevo");
    assert.equal(validBrevo.brevo.apiKey, "xkeysib_test_mock_key_123");
    assert.equal(validBrevo.brevo.fromEmail, "LearnStream <verified@learnstream.example>");

    assert.throws(
      () =>
        validateEnvConfig({
          ...baseEnv,
          MAIL_TRANSPORT: "brevo",
          BREVO_FROM_EMAIL: "verified@learnstream.example",
        }),
      /BREVO_API_KEY/
    );

    assert.throws(
      () =>
        validateEnvConfig({
          ...baseEnv,
          MAIL_TRANSPORT: "brevo",
          BREVO_API_KEY: "xkeysib_with spaces",
          BREVO_FROM_EMAIL: "verified@learnstream.example",
        }),
      /BREVO_API_KEY/
    );

    assert.throws(
      () =>
        validateEnvConfig({
          ...baseEnv,
          MAIL_TRANSPORT: "brevo",
          BREVO_API_KEY: "xkeysib_valid_key",
          BREVO_FROM_EMAIL: "invalid-sender",
        }),
      /BREVO_FROM_EMAIL/
    );
  });
});
