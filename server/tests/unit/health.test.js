import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/learnstream_test";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "test_refresh_secret_at_least_32_characters_long_2";

const { createApp } = await import("../../src/app.js");

function withMockedReadyState(state, fn) {
  Object.defineProperty(mongoose.connection, "readyState", {
    configurable: true,
    get: () => state,
  });

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      delete mongoose.connection.readyState;
    });
}

describe("API foundation", () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("returns 200 and healthy status when database is connected", async () => {
    await withMockedReadyState(1, async () => {
      const response = await fetch(`${baseUrl}/api/v1/health`);
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.status, "ok");
      assert.equal(body.data.service, "learnstream-api");
      assert.equal(body.data.database, "connected");
    });
  });

  it("returns 503 and degraded status when database is disconnected", async () => {
    await withMockedReadyState(0, async () => {
      const response = await fetch(`${baseUrl}/api/v1/health`);
      const body = await response.json();

      assert.equal(response.status, 503);
      assert.equal(body.success, false);
      assert.equal(body.data.status, "degraded");
      assert.equal(body.data.database, "disconnected");
    });
  });

  it("returns 404 JSON for unknown routes", async () => {
    const response = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.success, false);
    assert.match(body.message, /Route not found/);
  });

  it("returns 400 JSON for malformed JSON request bodies", async () => {
    const response = await fetch(`${baseUrl}/api/v1/health`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ invalid json",
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.ok(body.message);
  });
});
