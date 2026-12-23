export const DEFAULT_API_TIMEOUT_MS = 65000;
export const COLD_START_RETRY_DELAY_MS = 1200;

const RETRYABLE_METHODS = new Set(["get", "head"]);
const RETRYABLE_STATUS_CODES = new Set([502, 503, 504]);

export function isRetryableColdStartError(error) {
  const config = error?.config;
  if (!config || config._coldStartRetry) {
    return false;
  }

  if (error.code === "ERR_CANCELED" || error.name === "CanceledError" || config.signal?.aborted) {
    return false;
  }

  const method = String(config.method || "get").toLowerCase();
  if (!RETRYABLE_METHODS.has(method)) {
    return false;
  }

  if (!error.response) {
    return error.code !== "ECONNABORTED";
  }

  return RETRYABLE_STATUS_CODES.has(error.response.status);
}

export function delayWithSignal(ms, signal) {
  if (signal?.aborted) {
    const abortError = new Error("canceled");
    abortError.name = "CanceledError";
    abortError.code = "ERR_CANCELED";
    return Promise.reject(abortError);
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timer);
      const abortError = new Error("canceled");
      abortError.name = "CanceledError";
      abortError.code = "ERR_CANCELED";
      reject(abortError);
    }

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}
