import nodemailer from "nodemailer";
import { Resend } from "resend";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const SMTP_TIMEOUT_MS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
};

let cachedDefaultTransporter = null;
let cachedDefaultResendClient = null;

function createTransporterFromConfig(config) {
  if (config.mailTransport === "smtp") {
    return nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      ...SMTP_TIMEOUT_MS,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
      tls: {
        rejectUnauthorized: config.tlsRejectUnauthorized ?? true,
      },
    });
  }

  return nodemailer.createTransport({
    jsonTransport: true,
  });
}

function getDefaultTransporter() {
  if (!cachedDefaultTransporter) {
    cachedDefaultTransporter = createTransporterFromConfig(env);
  }
  return cachedDefaultTransporter;
}

function createResendClientFromConfig(config) {
  if (config.resendClient) {
    return config.resendClient;
  }
  const apiKey = config.resend?.apiKey;
  if (!apiKey) {
    throw new ApiError(503, "Resend API key is not configured.");
  }
  return new Resend(apiKey);
}

function getDefaultResendClient() {
  if (!cachedDefaultResendClient) {
    cachedDefaultResendClient = createResendClientFromConfig(env);
  }
  return cachedDefaultResendClient;
}

function formatSafeMailError(error) {
  const code = error?.code ? ` (${error.code})` : "";
  const responseCode = error?.responseCode ? ` [SMTP ${error.responseCode}]` : "";
  if (error?.code === "EAUTH" || error?.responseCode === 535) {
    return `SMTP authentication failed${code}${responseCode}: verify SMTP_USER and SMTP_PASS`;
  }
  if (error?.code === "ECONNECTION" || error?.code === "ECONNREFUSED" || error?.code === "ETIMEDOUT") {
    return `SMTP server unreachable${code}: verify SMTP_HOST and SMTP_PORT`;
  }
  return `Email transport error${code}${responseCode}`;
}

function formatSafeResendError(error) {
  const status = error?.statusCode ? ` [HTTP ${error.statusCode}]` : "";
  const name = error?.name ? ` (${error.name})` : "";
  const rawMessage = typeof error?.message === "string" ? error.message : "Resend delivery failed";
  const redactedMessage = rawMessage.replace(/\bre_[A-Za-z0-9_]+/g, "[REDACTED_KEY]");
  return `Resend API error${name}${status}: ${redactedMessage}`;
}

export function createMailService(customSender = null, transportConfig = null) {
  const activeConfig = transportConfig || env;
  const localTransporter = transportConfig
    ? createTransporterFromConfig(transportConfig)
    : null;
  const localResendClient =
    transportConfig && activeConfig.mailTransport === "resend"
      ? createResendClientFromConfig(transportConfig)
      : null;

  function resolveTransporter() {
    return localTransporter || getDefaultTransporter();
  }

  function resolveResendClient() {
    return localResendClient || getDefaultResendClient();
  }

  async function verifyConnection() {
    if (customSender) {
      return true;
    }
    if (activeConfig.mailTransport === "resend") {
      if (!activeConfig.resend?.fromEmail || (!activeConfig.resendClient && !activeConfig.resend?.apiKey)) {
        throw new ApiError(503, "Resend email configuration is incomplete.");
      }
      return true;
    }
    if (activeConfig.mailTransport !== "smtp") {
      return true;
    }

    try {
      await resolveTransporter().verify();
      return true;
    } catch (error) {
      console.error(formatSafeMailError(error));
      throw new ApiError(503, "SMTP mail server connection verification failed.");
    }
  }

  async function sendViaResend({ to, subject, text, html }) {
    const fromEmail = activeConfig.resend?.fromEmail;
    if (!fromEmail) {
      throw new ApiError(503, "Resend sender email is not configured.");
    }

    try {
      const resendClient = resolveResendClient();
      const result = await resendClient.emails.send({
        from: fromEmail,
        to,
        subject,
        text,
        html,
      });

      if (result?.error || !result?.data?.id) {
        const apiError = result?.error || new Error("Resend did not return a message ID");
        console.error(`Email delivery failed for "${subject}": ${formatSafeResendError(apiError)}`);
        throw new ApiError(503, "Unable to deliver email right now. Please try again shortly.");
      }

      return {
        messageId: result.data.id,
        provider: "resend",
        accepted: [to],
      };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      console.error(`Email delivery failed for "${subject}": ${formatSafeResendError(error)}`);
      throw new ApiError(503, "Unable to deliver email right now. Please try again shortly.");
    }
  }

  async function sendMail({ to, subject, text, html }) {
    if (customSender) {
      return customSender({ to, subject, text, html });
    }

    if (activeConfig.mailTransport === "resend") {
      return sendViaResend({ to, subject, text, html });
    }

    try {
      const transporter = resolveTransporter();
      const info = await transporter.sendMail({
        from: activeConfig.smtp.from,
        to,
        subject,
        text,
        html,
      });

      if (activeConfig.mailTransport === "smtp") {
        const accepted = Array.isArray(info?.accepted) ? info.accepted : [];
        const rejected = Array.isArray(info?.rejected) ? info.rejected : [];
        if (accepted.length === 0 || rejected.includes(to)) {
          throw new ApiError(
            503,
            "SMTP server rejected the recipient address. Verification email was not delivered."
          );
        }
      }

      // Only preview local jsonTransport emails during local development, never in production
      if (activeConfig.nodeEnv === "development" && activeConfig.mailTransport === "json") {
        console.info(`[DEV MAIL PREVIEW] To: ${to} | Subject: ${subject}\n${text}`);
      }

      return info;
    } catch (error) {
      if (error instanceof ApiError) {
        console.error(`Email delivery failed for "${subject}": ${error.message}`);
        throw error;
      }
      console.error(`Email delivery failed for "${subject}": ${formatSafeMailError(error)}`);
      throw new ApiError(503, "Unable to deliver email right now. Please try again shortly.");
    }
  }

  async function sendVerificationOtpEmail({ to, name, otp, expiresMinutes }) {
    const subject = "Verify your LearnStream email address";
    const text = [
      `Hi ${name},`,
      "",
      `Your LearnStream email verification code is: ${otp}`,
      `This code expires in ${expiresMinutes} minutes.`,
      "If you did not create a LearnStream account, you can safely ignore this email.",
    ].join("\n");

    const html = `
      <p>Hi ${name},</p>
      <p>Your LearnStream email verification code is:</p>
      <p style="font-size:24px;font-weight:bold;letter-spacing:4px;">${otp}</p>
      <p>This code expires in ${expiresMinutes} minutes.</p>
      <p>If you did not create a LearnStream account, you can safely ignore this email.</p>
    `;

    return sendMail({ to, subject, text, html });
  }

  async function sendLoginOtpEmail({ to, name, otp, deviceName, approximateLocation, expiresMinutes }) {
    const subject = "LearnStream login verification code";
    const text = [
      `Hi ${name},`,
      "",
      `A login attempt was detected from an unrecognized device: ${deviceName} (approx. location: ${approximateLocation}).`,
      `Your LearnStream login verification code is: ${otp}`,
      `This code expires in ${expiresMinutes} minutes.`,
      "If this was not you, change your password immediately.",
    ].join("\n");

    const html = `
      <p>Hi ${name},</p>
      <p>A login attempt was detected from an unrecognized device: <strong>${deviceName}</strong> (approx. location: ${approximateLocation}).</p>
      <p>Your LearnStream login verification code is:</p>
      <p style="font-size:24px;font-weight:bold;letter-spacing:4px;">${otp}</p>
      <p>This code expires in ${expiresMinutes} minutes.</p>
      <p>If this was not you, change your password immediately.</p>
    `;

    return sendMail({ to, subject, text, html });
  }

  return {
    verifyConnection,
    sendMail,
    sendVerificationOtpEmail,
    sendLoginOtpEmail,
  };
}
