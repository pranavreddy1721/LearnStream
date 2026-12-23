import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  DEFAULT_API_TIMEOUT_MS,
  delayWithSignal,
  isRetryableColdStartError,
} from "../src/utils/requestRetry.js";

describe("Frontend cold-start API timeout and retry guards", () => {
  it("configures a cold-start-safe timeout in apiClient without changing VITE_API_BASE_URL wiring", () => {
    const apiSource = fs.readFileSync(path.resolve("src/services/api.js"), "utf8");

    assert.ok(DEFAULT_API_TIMEOUT_MS >= 60000);
    assert.match(apiSource, /timeout:\s*DEFAULT_API_TIMEOUT_MS/);
    assert.match(apiSource, /import\.meta\.env\.VITE_API_BASE_URL/);
  });

  it("retries transient 502/503/504 and network errors once for idempotent GET/HEAD requests", () => {
    assert.equal(
      isRetryableColdStartError({
        config: { method: "get" },
        response: { status: 502 },
      }),
      true
    );
    assert.equal(
      isRetryableColdStartError({
        config: { method: "HEAD" },
        response: { status: 503 },
      }),
      true
    );
    assert.equal(
      isRetryableColdStartError({
        config: { method: "get" },
        code: "ERR_NETWORK",
      }),
      true
    );
    assert.equal(
      isRetryableColdStartError({
        config: { method: "get", _coldStartRetry: true },
        response: { status: 503 },
      }),
      false
    );
  });

  it("never retries POST mutations, full timeouts, HTTP 401/400, or aborted requests", () => {
    assert.equal(
      isRetryableColdStartError({
        config: { method: "post" },
        response: { status: 503 },
      }),
      false
    );
    assert.equal(
      isRetryableColdStartError({
        config: { method: "get" },
        code: "ECONNABORTED",
      }),
      false
    );
    assert.equal(
      isRetryableColdStartError({
        config: { method: "get" },
        response: { status: 401 },
      }),
      false
    );

    const controller = new AbortController();
    controller.abort();
    assert.equal(
      isRetryableColdStartError({
        config: { method: "get", signal: controller.signal },
        response: { status: 502 },
      }),
      false
    );
  });

  it("rejects delayWithSignal immediately if aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await assert.rejects(
      () => delayWithSignal(100, controller.signal),
      (err) => err.code === "ERR_CANCELED"
    );
  });
});
