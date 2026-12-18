import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const emptyToUndefined = (value) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

function parseCorsOrigins(clientUrl, extraOriginsRaw) {
  const originSet = new Set([new URL(clientUrl).origin]);
  if (extraOriginsRaw) {
    for (const part of extraOriginsRaw.split(",")) {
      const trimmed = part.trim();
      if (trimmed) {
        originSet.add(new URL(trimmed).origin);
      }
    }
  }
  return Array.from(originSet);
}

function resolveTrustProxy(nodeEnv, rawValue) {
  if (rawValue === undefined) {
    return nodeEnv === "production" ? 1 : false;
  }
  if (rawValue === "false" || rawValue === "0") {
    return false;
  }
  return 1;
}

function resolveCookieSameSite(nodeEnv, clientUrl, rawSameSite) {
  if (rawSameSite) {
    return rawSameSite;
  }
  if (nodeEnv === "production" && clientUrl.startsWith("https://")) {
    return "none";
  }
  return "lax";
}

function isValidSenderAddress(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return false;
  const bracketMatch = /^.+<\s*([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)\s*>$/.exec(trimmed);
  if (bracketMatch) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "test", "production"]).default("development")
  ),
  PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65535).default(5000)
  ),
  MONGO_URI: z
    .string()
    .trim()
    .refine(
      (value) => value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
      "MONGO_URI must start with mongodb:// or mongodb+srv://"
    ),
  CLIENT_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default("http://localhost:5173")
  ),
  CORS_ORIGINS: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  TRUST_PROXY: z.preprocess(
    emptyToUndefined,
    z.enum(["0", "1", "true", "false"]).optional()
  ),
  COOKIE_SAME_SITE: z.preprocess(
    emptyToUndefined,
    z.enum(["strict", "lax", "none"]).optional()
  ),
  JWT_ACCESS_SECRET: z
    .string()
    .trim()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z
    .string()
    .trim()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z.preprocess(
    emptyToUndefined,
    z.string().trim().default("15m")
  ),
  JWT_REFRESH_EXPIRES_IN: z.preprocess(
    emptyToUndefined,
    z.string().trim().default("7d")
  ),
  STREAM_TOKEN_EXPIRES_IN: z.preprocess(
    emptyToUndefined,
    z.string().trim().default("10m")
  ),
  BCRYPT_SALT_ROUNDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(10).max(14).default(12)
  ),
  MAIL_TRANSPORT: z.preprocess(
    emptyToUndefined,
    z.enum(["smtp", "resend", "brevo", "json"]).default("json")
  ),
  SMTP_HOST: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  SMTP_PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65535).default(587)
  ),
  SMTP_SECURE: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).default("false").transform((val) => val === "true")
  ),
  SMTP_USER: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  SMTP_PASS: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_FROM: z.preprocess(
    emptyToUndefined,
    z.string().trim().default("LearnStream <no-reply@learnstream.local>")
  ),
  RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  RESEND_FROM_EMAIL: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  BREVO_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  BREVO_FROM_EMAIL: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  RAZORPAY_KEY_ID: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .refine((val) => !val.startsWith("rzp_live_"), "Only Razorpay Test Mode keys (rzp_test_*) are allowed")
      .optional()
  ),
  RAZORPAY_KEY_SECRET: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  RAZORPAY_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  TRANSLATION_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(["none", "libretranslate"]).default("none")
  ),
  TRANSLATION_API_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  TRANSLATION_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  MEDIA_STORAGE_PROVIDER: z.preprocess(
    (value) => {
      const normalized = emptyToUndefined(value);
      return typeof normalized === "string" && normalized.toLowerCase() === "r2"
        ? "s3"
        : normalized;
    },
    z.enum(["local", "s3"]).default("local")
  ),
  S3_BUCKET: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  S3_REGION: z.preprocess(emptyToUndefined, z.string().trim().default("auto")),
  S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
  S3_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  S3_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  S3_FORCE_PATH_STYLE: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).default("false").transform((val) => val === "true")
  ),
  S3_SIGNED_URL_EXPIRES_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(30).max(3600).default(300)
  ),
  S3_KEY_PREFIX: z.preprocess(emptyToUndefined, z.string().trim().default("learnstream-media")),
  GEO_HEADER_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(["none", "cloudflare", "vercel"]).default("none")
  ),
  TURN_URLS: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  TURN_SECRET: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  TURN_STATIC_USERNAME: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  TURN_STATIC_CREDENTIAL: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  TURN_CREDENTIAL_TTL_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(60).max(86400).default(3600)
  ),
})
  .refine((data) => data.JWT_ACCESS_SECRET !== data.JWT_REFRESH_SECRET, {
    message: "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different",
    path: ["JWT_REFRESH_SECRET"],
  })
  .refine(
    (data) =>
      data.MAIL_TRANSPORT !== "smtp" ||
      Boolean(data.SMTP_HOST && data.SMTP_USER && data.SMTP_PASS),
    {
      message: "SMTP_HOST, SMTP_USER, and SMTP_PASS are required when MAIL_TRANSPORT=smtp",
      path: ["SMTP_HOST"],
    }
  )
  .refine(
    (data) =>
      data.MAIL_TRANSPORT !== "resend" ||
      Boolean(data.RESEND_API_KEY && !/\s/.test(data.RESEND_API_KEY)),
    {
      message: "Valid RESEND_API_KEY (without spaces) is required when MAIL_TRANSPORT=resend",
      path: ["RESEND_API_KEY"],
    }
  )
  .refine(
    (data) =>
      data.MAIL_TRANSPORT !== "resend" || isValidSenderAddress(data.RESEND_FROM_EMAIL),
    {
      message:
        "Valid RESEND_FROM_EMAIL (e.g. no-reply@domain.com or Name <no-reply@domain.com>) is required when MAIL_TRANSPORT=resend",
      path: ["RESEND_FROM_EMAIL"],
    }
  )
  .refine(
    (data) =>
      data.MAIL_TRANSPORT !== "brevo" ||
      Boolean(data.BREVO_API_KEY && !/\s/.test(data.BREVO_API_KEY)),
    {
      message: "Valid BREVO_API_KEY (without spaces) is required when MAIL_TRANSPORT=brevo",
      path: ["BREVO_API_KEY"],
    }
  )
  .refine(
    (data) =>
      data.MAIL_TRANSPORT !== "brevo" || isValidSenderAddress(data.BREVO_FROM_EMAIL),
    {
      message:
        "Valid BREVO_FROM_EMAIL (e.g. no-reply@domain.com or Name <no-reply@domain.com>) is required when MAIL_TRANSPORT=brevo",
      path: ["BREVO_FROM_EMAIL"],
    }
  )
  .refine(
    (data) =>
      data.NODE_ENV !== "production" ||
      data.MAIL_TRANSPORT === "smtp" ||
      data.MAIL_TRANSPORT === "resend" ||
      data.MAIL_TRANSPORT === "brevo",
    {
      message: "MAIL_TRANSPORT must be smtp, resend, or brevo in production",
      path: ["MAIL_TRANSPORT"],
    }
  )
  .refine(
    (data) => data.TRANSLATION_PROVIDER !== "libretranslate" || Boolean(data.TRANSLATION_API_URL),
    {
      message: "TRANSLATION_API_URL is required when TRANSLATION_PROVIDER=libretranslate",
      path: ["TRANSLATION_API_URL"],
    }
  )
  .refine(
    (data) => {
      if (!data.CORS_ORIGINS) return true;
      return data.CORS_ORIGINS.split(",")
        .map((v) => v.trim())
        .filter(Boolean)
        .every((candidate) => {
          try {
            const parsedUrl = new URL(candidate);
            return parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:";
          } catch {
            return false;
          }
        });
    },
    {
      message: "CORS_ORIGINS must be a comma-separated list of valid HTTP/HTTPS URLs",
      path: ["CORS_ORIGINS"],
    }
  )
  .refine(
    (data) =>
      data.COOKIE_SAME_SITE !== "none" ||
      data.NODE_ENV !== "production" ||
      data.CLIENT_URL.startsWith("https://"),
    {
      message: "COOKIE_SAME_SITE=none in production requires an https:// CLIENT_URL",
      path: ["COOKIE_SAME_SITE"],
    }
  )
  .refine(
    (data) =>
      data.MEDIA_STORAGE_PROVIDER !== "s3" ||
      Boolean(data.S3_BUCKET && data.S3_REGION && data.S3_ACCESS_KEY_ID && data.S3_SECRET_ACCESS_KEY),
    {
      message:
        "S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required when MEDIA_STORAGE_PROVIDER=s3/r2",
      path: ["S3_BUCKET"],
    }
  );

export function validateEnvConfig(rawEnv) {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formattedErrors = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");

    throw new Error(`Invalid environment configuration: ${formattedErrors}`);
  }

  const normalizedClientUrl = new URL(parsed.data.CLIENT_URL).origin;

  return {
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    mongoUri: parsed.data.MONGO_URI,
    clientUrl: normalizedClientUrl,
    corsOrigins: parseCorsOrigins(normalizedClientUrl, parsed.data.CORS_ORIGINS),
    trustProxy: resolveTrustProxy(parsed.data.NODE_ENV, parsed.data.TRUST_PROXY),
    cookieSameSite: resolveCookieSameSite(
      parsed.data.NODE_ENV,
      normalizedClientUrl,
      parsed.data.COOKIE_SAME_SITE
    ),
    jwtAccessSecret: parsed.data.JWT_ACCESS_SECRET,
    jwtRefreshSecret: parsed.data.JWT_REFRESH_SECRET,
    jwtAccessExpiresIn: parsed.data.JWT_ACCESS_EXPIRES_IN,
    jwtRefreshExpiresIn: parsed.data.JWT_REFRESH_EXPIRES_IN,
    streamTokenExpiresIn: parsed.data.STREAM_TOKEN_EXPIRES_IN,
    bcryptSaltRounds: parsed.data.BCRYPT_SALT_ROUNDS,
    mailTransport: parsed.data.MAIL_TRANSPORT,
    smtp: {
      host: parsed.data.SMTP_HOST,
      port: parsed.data.SMTP_PORT,
      secure: parsed.data.SMTP_SECURE,
      user: parsed.data.SMTP_USER,
      pass: parsed.data.SMTP_PASS,
      from: parsed.data.SMTP_FROM,
    },
    resend: {
      apiKey: parsed.data.RESEND_API_KEY || "",
      fromEmail: parsed.data.RESEND_FROM_EMAIL || "",
    },
    brevo: {
      apiKey: parsed.data.BREVO_API_KEY || "",
      fromEmail: parsed.data.BREVO_FROM_EMAIL || "",
    },
    razorpay: {
      keyId: parsed.data.RAZORPAY_KEY_ID || "",
      keySecret: parsed.data.RAZORPAY_KEY_SECRET || "",
      webhookSecret: parsed.data.RAZORPAY_WEBHOOK_SECRET || "",
    },
    translation: {
      provider: parsed.data.TRANSLATION_PROVIDER,
      apiUrl: parsed.data.TRANSLATION_API_URL || "",
      apiKey: parsed.data.TRANSLATION_API_KEY || "",
    },
    mediaStorage: {
      provider: parsed.data.MEDIA_STORAGE_PROVIDER,
      s3Bucket: parsed.data.S3_BUCKET || "",
      s3Region: parsed.data.S3_REGION || "auto",
      s3Endpoint: parsed.data.S3_ENDPOINT || "",
      s3AccessKeyId: parsed.data.S3_ACCESS_KEY_ID || "",
      s3SecretAccessKey: parsed.data.S3_SECRET_ACCESS_KEY || "",
      s3ForcePathStyle: parsed.data.S3_FORCE_PATH_STYLE,
      s3SignedUrlExpiresSeconds: parsed.data.S3_SIGNED_URL_EXPIRES_SECONDS,
      s3KeyPrefix: parsed.data.S3_KEY_PREFIX,
    },
    geoHeaderProvider: parsed.data.GEO_HEADER_PROVIDER,
    webrtc: {
      turnUrls: (parsed.data.TURN_URLS || "")
        .split(",")
        .map((url) => url.trim())
        .filter(Boolean),
      turnSecret: parsed.data.TURN_SECRET || "",
      turnStaticUsername: parsed.data.TURN_STATIC_USERNAME || "",
      turnStaticCredential: parsed.data.TURN_STATIC_CREDENTIAL || "",
      turnCredentialTtlSeconds: parsed.data.TURN_CREDENTIAL_TTL_SECONDS,
    },
  };
}

export const env = validateEnvConfig(process.env);
