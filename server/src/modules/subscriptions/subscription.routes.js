import { Router } from "express";
import {
  requireAuth,
  requireVerifiedEmail,
  verifyTrustedOrigin,
} from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { createRazorpayService } from "../../services/razorpay.service.js";
import {
  createCheckoutOrderSchema,
  downgradeSubscriptionSchema,
  failCheckoutPaymentSchema,
  verifyCheckoutPaymentSchema,
} from "../../validators/subscription.validator.js";
import { createSubscriptionController } from "./subscription.controller.js";

export function createSubscriptionRouter({ paymentGateway } = {}) {
  const router = Router();
  const razorpayService = createRazorpayService(paymentGateway);
  const controller = createSubscriptionController(razorpayService);

  router.get("/plans", controller.getPlans);
  // Verified exclusively via HMAC-SHA256 x-razorpay-signature over req.rawBody
  router.post("/webhook", controller.handleWebhook);

  router.get("/me", requireAuth, requireVerifiedEmail, controller.getMySubscription);
  router.post(
    "/checkout/order",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(createCheckoutOrderSchema),
    controller.createOrder
  );
  router.post(
    "/checkout/verify",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(verifyCheckoutPaymentSchema),
    controller.verifyPayment
  );
  router.post(
    "/checkout/fail",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(failCheckoutPaymentSchema),
    controller.failPayment
  );
  router.post(
    "/cancel",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    controller.cancelSubscription
  );
  router.post(
    "/downgrade",
    verifyTrustedOrigin,
    requireAuth,
    requireVerifiedEmail,
    validate(downgradeSubscriptionSchema),
    controller.downgradeSubscription
  );
  router.get("/transactions", requireAuth, requireVerifiedEmail, controller.getTransactions);
  router.get("/invoices", requireAuth, requireVerifiedEmail, controller.getInvoices);
  router.get("/invoices/:invoiceId", requireAuth, requireVerifiedEmail, controller.getInvoice);

  return router;
}
