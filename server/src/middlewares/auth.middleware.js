import { env } from "../config/env.js";
import { USER_ROLES } from "../constants/roles.js";
import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { verifyAccessToken, verifyStreamToken } from "../utils/token.js";

function extractAccessToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      return token;
    }
  }

  return req.cookies?.accessToken || null;
}

export function verifyTrustedOrigin(req, _res, next) {
  const origin = req.headers.origin;
  if (origin) {
    if (!env.corsOrigins.includes(origin)) {
      return next(new ApiError(403, "Cross-origin request rejected"));
    }
    return next();
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      if (!env.corsOrigins.includes(refererOrigin)) {
        return next(new ApiError(403, "Cross-origin request rejected"));
      }
    } catch {
      return next(new ApiError(403, "Cross-origin request rejected"));
    }
  }

  return next();
}

export async function requireAuth(req, _res, next) {
  const token = extractAccessToken(req);

  if (!token) {
    throw new ApiError(401, "Authentication required");
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch {
    throw new ApiError(401, "Invalid or expired access token");
  }

  const user = await User.findById(decoded.sub);
  if (!user || !user.isActive) {
    throw new ApiError(401, "Account is unavailable or deactivated");
  }

  if (typeof decoded.tokenVersion !== "number" || decoded.tokenVersion !== user.tokenVersion) {
    throw new ApiError(401, "Invalid or expired access token");
  }

  req.user = user;
  next();
}

export async function requireStreamAuth(req, res, next) {
  const streamToken = typeof req.query?.token === "string" ? req.query.token.trim() : "";

  if (!streamToken) {
    return requireAuth(req, res, next);
  }

  let decoded;
  try {
    decoded = verifyStreamToken(streamToken);
  } catch {
    throw new ApiError(401, "Invalid or expired stream token");
  }

  if (String(decoded.lessonId) !== String(req.params.lessonId || "")) {
    throw new ApiError(403, "Stream token is not valid for this lesson");
  }

  const user = await User.findById(decoded.sub);
  if (!user || !user.isActive) {
    throw new ApiError(401, "Account is unavailable or deactivated");
  }

  if (typeof decoded.tokenVersion !== "number" || decoded.tokenVersion !== user.tokenVersion) {
    throw new ApiError(401, "Invalid or expired stream token");
  }

  req.user = user;
  req.streamAuth = decoded;
  return next();
}

export async function optionalAuth(req, _res, next) {
  const token = extractAccessToken(req);
  if (!token) {
    return next();
  }

  try {
    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.sub);
    if (
      user &&
      user.isActive &&
      typeof decoded.tokenVersion === "number" &&
      decoded.tokenVersion === user.tokenVersion
    ) {
      req.user = user;
    }
  } catch {
    // Public route proceeds unauthenticated if optional token is invalid or expired
  }

  return next();
}

export function requireVerifiedEmail(req, _res, next) {
  if (!req.user?.isEmailVerified) {
    return next(
      new ApiError(403, "Please verify your email address to access this feature")
    );
  }

  return next();
}

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== USER_ROLES.ADMIN) {
    return next(new ApiError(403, "Admin access required"));
  }

  return next();
}
