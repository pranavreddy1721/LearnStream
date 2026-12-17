import { apiClient } from "@/services/api";

export async function fetchSubscriptionPlans(signal) {
  const response = await apiClient.get("/subscriptions/plans", { signal });
  return response.data;
}

export async function fetchMySubscription(signal) {
  const response = await apiClient.get("/subscriptions/me", { signal });
  return response.data;
}

export async function createSubscriptionOrder(planCode) {
  const response = await apiClient.post("/subscriptions/checkout/order", { planCode });
  return response.data;
}

export async function verifySubscriptionPayment(payload) {
  const response = await apiClient.post("/subscriptions/checkout/verify", payload);
  return response.data;
}

export async function recordSubscriptionFailure(payload) {
  const response = await apiClient.post("/subscriptions/checkout/fail", payload);
  return response.data;
}

export async function cancelSubscriptionRequest() {
  const response = await apiClient.post("/subscriptions/cancel");
  return response.data;
}

export async function downgradeSubscriptionRequest(payload) {
  const response = await apiClient.post("/subscriptions/downgrade", payload);
  return response.data;
}

export async function fetchTransactions(limit = 20, signal) {
  const response = await apiClient.get("/subscriptions/transactions", {
    params: { limit },
    signal,
  });
  return response.data;
}

export async function fetchInvoices(limit = 20, signal) {
  const response = await apiClient.get("/subscriptions/invoices", {
    params: { limit },
    signal,
  });
  return response.data;
}

export async function fetchInvoiceById(invoiceId, signal) {
  const response = await apiClient.get(`/subscriptions/invoices/${invoiceId}`, { signal });
  return response.data;
}

let razorpayScriptPromise = null;

export function loadRazorpayCheckoutScript() {
  if (typeof window !== "undefined" && window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => {
        if (window.Razorpay) {
          resolve(window.Razorpay);
        } else {
          razorpayScriptPromise = null;
          reject(new Error("Razorpay Checkout failed to initialize"));
        }
      };
      script.onerror = () => {
        razorpayScriptPromise = null;
        reject(new Error("Unable to load Razorpay Checkout script"));
      };
      document.body.appendChild(script);
    });
  }

  return razorpayScriptPromise;
}
