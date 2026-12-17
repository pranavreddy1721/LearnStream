import crypto from "node:crypto";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export function createRazorpayService(customGateway) {
  function getCredentials() {
    const keyId = customGateway?.keyId || env.razorpay.keyId;
    const keySecret = customGateway?.keySecret || env.razorpay.keySecret;

    if (!keyId || !keySecret) {
      throw new ApiError(
        503,
        "Razorpay Test Mode keys are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server/.env."
      );
    }

    if (keyId.startsWith("rzp_live_")) {
      throw new ApiError(400, "Only Razorpay Test Mode keys (rzp_test_*) are supported.");
    }

    return { keyId, keySecret };
  }

  async function createOrder({ amountPaise, currency = "INR", receipt, notes = {} }) {
    if (customGateway?.createOrder) {
      return customGateway.createOrder({ amountPaise, currency, receipt, notes });
    }

    const { keyId, keySecret } = getCredentials();
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

    let response;
    try {
      response = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency,
          receipt,
          notes,
        }),
      });
    } catch {
      throw new ApiError(502, "Unable to reach Razorpay Test Mode gateway right now.");
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.id) {
      const gatewayMessage =
        payload?.error?.description || "Unable to create Razorpay checkout order.";
      throw new ApiError(502, gatewayMessage);
    }

    return {
      orderId: payload.id,
      amountPaise: payload.amount,
      currency: payload.currency,
      keyId,
    };
  }

  function verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
    const { keySecret } = getCredentials();

    const expectedHex = crypto
      .createHmac("sha256", keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest("hex");

    const providedBuf = Buffer.from(String(razorpaySignature || ""), "utf8");
    const expectedBuf = Buffer.from(expectedHex, "utf8");

    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  function verifyWebhookSignature({ rawBody, signature }) {
    const webhookSecret = customGateway?.webhookSecret || env.razorpay.webhookSecret;
    if (!webhookSecret) {
      throw new ApiError(503, "Razorpay webhook secret is not configured");
    }

    const expectedHex = crypto
      .createHmac("sha256", webhookSecret)
      .update(String(rawBody || ""), "utf8")
      .digest("hex");

    const providedBuf = Buffer.from(String(signature || ""), "utf8");
    const expectedBuf = Buffer.from(expectedHex, "utf8");

    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  return {
    createOrder,
    verifyPaymentSignature,
    verifyWebhookSignature,
  };
}
