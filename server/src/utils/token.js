import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AUTH_SECURITY } from "../constants/auth.js";

const DURATION_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(duration, fallbackMs) {
  const match = /^(\d+)([smhd])$/.exec(String(duration).trim());
  if (!match) {
    return fallbackMs;
  }

  return Number(match[1]) * DURATION_UNITS_MS[match[2]];
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      tokenType: "access",
      tokenVersion: user.tokenVersion ?? 0,
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

export function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tokenType: "refresh",
      tokenVersion: user.tokenVersion ?? 0,
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );
}

export function signLoginChallengeToken(user, deviceFingerprint) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tokenType: "login_challenge",
      deviceFingerprint,
      tokenVersion: user.tokenVersion ?? 0,
    },
    env.jwtAccessSecret,
    { expiresIn: AUTH_SECURITY.LOGIN_CHALLENGE_EXPIRES_IN }
  );
}

export function signStreamToken(user, lessonId) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tokenType: "stream",
      lessonId: lessonId.toString(),
      tokenVersion: user.tokenVersion ?? 0,
    },
    env.jwtAccessSecret,
    { expiresIn: env.streamTokenExpiresIn || "10m" }
  );
}

export function signDownloadToken(user, downloadId, lessonId) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tokenType: "download",
      downloadId: downloadId.toString(),
      lessonId: lessonId.toString(),
      tokenVersion: user.tokenVersion ?? 0,
    },
    env.jwtAccessSecret,
    { expiresIn: "5m" }
  );
}

export function verifyAccessToken(token) {
  const decoded = jwt.verify(token, env.jwtAccessSecret);
  if (decoded.tokenType && decoded.tokenType !== "access") {
    throw new jwt.JsonWebTokenError("Invalid access token payload");
  }
  return decoded;
}

export function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, env.jwtRefreshSecret);
  if (decoded.tokenType !== "refresh") {
    throw new jwt.JsonWebTokenError("Invalid refresh token payload");
  }
  return decoded;
}

export function verifyLoginChallengeToken(token) {
  const decoded = jwt.verify(token, env.jwtAccessSecret);
  if (decoded.tokenType !== "login_challenge" || !decoded.deviceFingerprint) {
    throw new jwt.JsonWebTokenError("Invalid login challenge token");
  }
  return decoded;
}

export function verifyDownloadToken(token) {
  const decoded = jwt.verify(token, env.jwtAccessSecret);
  if (decoded.tokenType !== "download" || !decoded.downloadId || !decoded.lessonId) {
    throw new jwt.JsonWebTokenError("Invalid download token");
  }
  return decoded;
}

export function verifyStreamToken(token) {
  const decoded = jwt.verify(token, env.jwtAccessSecret);
  if (decoded.tokenType !== "stream" || !decoded.lessonId) {
    throw new jwt.JsonWebTokenError("Invalid stream token payload");
  }
  return decoded;
}

export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function timingSafeTokenMatch(rawToken, storedHash) {
  if (!rawToken || !storedHash) {
    return false;
  }

  const candidateBuf = Buffer.from(hashToken(rawToken), "utf8");
  const storedBuf = Buffer.from(storedHash, "utf8");

  if (candidateBuf.length !== storedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}

export function getAuthCookieOptions(path, maxAge) {
  const isSecure = env.nodeEnv === "production" || env.cookieSameSite === "none";

  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: env.cookieSameSite,
    path,
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}
