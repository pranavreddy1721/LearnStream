import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

function normalizeError(err) {
  if (err instanceof ApiError) {
    return err;
  }

  if (err?.code === 11000) {
    const duplicateField = Object.keys(err.keyPattern || {})[0];
    const message = duplicateField
      ? `${duplicateField} is already registered`
      : "Duplicate value violates unique constraint";
    return new ApiError(409, message);
  }

  if (err?.name === "ValidationError") {
    const errors = Object.values(err.errors || {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    return new ApiError(400, "Validation failed", errors);
  }

  if (err?.name === "CastError") {
    return new ApiError(400, `Invalid value for ${err.path}`);
  }

  return null;
}

export function errorHandler(err, _req, res, _next) {
  const normalized = normalizeError(err);
  const activeError = normalized ?? err;

  const rawStatus =
    activeError instanceof ApiError
      ? activeError.statusCode
      : (activeError?.statusCode ?? activeError?.status);
  const statusCode =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;

  const isClientError = statusCode < 500;
  const message =
    activeError instanceof ApiError || isClientError || env.nodeEnv !== "production"
      ? activeError.message || "Internal server error"
      : "Internal server error";

  const payload = {
    success: false,
    message,
    ...(activeError instanceof ApiError && activeError.errors.length > 0
      ? { errors: activeError.errors }
      : {}),
    ...(env.nodeEnv === "development" && !isClientError ? { stack: activeError.stack } : {}),
  };

  res.status(statusCode).json(payload);
}
