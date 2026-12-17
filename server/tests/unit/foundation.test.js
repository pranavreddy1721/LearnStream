import assert from "node:assert/strict";
import { describe, it } from "node:test";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/learnstream_test";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "test_refresh_secret_at_least_32_characters_long_2";

const { getDatabaseStatus } = await import("../../src/config/db.js");
const { errorHandler, notFoundHandler } = await import("../../src/middlewares/error.middleware.js");
const { ApiError } = await import("../../src/utils/ApiError.js");
const { ApiResponse } = await import("../../src/utils/ApiResponse.js");

function createMockResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("Core backend utilities and middleware", () => {
  it("ApiResponse sets success based on HTTP status code", () => {
    const okResponse = new ApiResponse(201, { id: 1 }, "Created");
    const degradedResponse = new ApiResponse(503, { status: "degraded" }, "Unavailable");

    assert.equal(okResponse.success, true);
    assert.equal(okResponse.statusCode, 201);
    assert.deepEqual(okResponse.data, { id: 1 });
    assert.equal(degradedResponse.success, false);
  });

  it("ApiError captures statusCode, message, and field errors", () => {
    const error = new ApiError(422, "Validation failed", [{ field: "email" }]);

    assert.ok(error instanceof Error);
    assert.equal(error.statusCode, 422);
    assert.equal(error.message, "Validation failed");
    assert.equal(error.success, false);
    assert.deepEqual(error.errors, [{ field: "email" }]);
  });

  it("getDatabaseStatus maps Mongoose readyState numbers to labels", () => {
    const expected = {
      0: "disconnected",
      1: "connected",
      2: "connecting",
      3: "disconnecting",
    };

    try {
      for (const [state, label] of Object.entries(expected)) {
        Object.defineProperty(mongoose.connection, "readyState", {
          configurable: true,
          get: () => Number(state),
        });
        assert.equal(getDatabaseStatus(), label);
      }
    } finally {
      delete mongoose.connection.readyState;
    }
  });

  it("notFoundHandler forwards a 404 ApiError", () => {
    let forwardedError = null;
    notFoundHandler({ method: "GET", originalUrl: "/api/v1/missing" }, {}, (err) => {
      forwardedError = err;
    });

    assert.ok(forwardedError instanceof ApiError);
    assert.equal(forwardedError.statusCode, 404);
    assert.match(forwardedError.message, /GET \/api\/v1\/missing/);
  });

  it("errorHandler formats ApiError and unexpected 500 errors", () => {
    const apiRes = createMockResponse();
    errorHandler(new ApiError(400, "Bad input", ["invalid"]), {}, apiRes, () => {});
    assert.equal(apiRes.statusCode, 400);
    assert.deepEqual(apiRes.body, {
      success: false,
      message: "Bad input",
      errors: ["invalid"],
    });

    const unexpectedRes = createMockResponse();
    errorHandler(new Error("Unexpected failure"), {}, unexpectedRes, () => {});
    assert.equal(unexpectedRes.statusCode, 500);
    assert.equal(unexpectedRes.body.success, false);
    assert.equal(unexpectedRes.body.message, "Unexpected failure");
    assert.equal(unexpectedRes.body.stack, undefined);
  });
});
