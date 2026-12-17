import { ApiResponse } from "../../utils/ApiResponse.js";
import {
  cancelUserSubscription,
  createCheckoutOrder,
  downgradeUserSubscription,
  getInvoiceByIdForUser,
  getUserInvoices,
  getUserTransactions,
  listSubscriptionPlans,
  processRazorpayWebhookEvent,
  recordCheckoutFailure,
  resolveEffectiveSubscription,
  verifyCheckoutPayment,
} from "./subscription.service.js";

export function createSubscriptionController(razorpayService) {
  async function getPlans(_req, res) {
    const plans = await listSubscriptionPlans();
    res.status(200).json(new ApiResponse(200, { plans }, "Subscription plans retrieved"));
  }

  async function getMySubscription(req, res) {
    const subscription = await resolveEffectiveSubscription(req.user._id);
    res
      .status(200)
      .json(new ApiResponse(200, { subscription }, "Current subscription retrieved"));
  }

  async function createOrder(req, res) {
    const order = await createCheckoutOrder(
      { userId: req.user._id, planCode: req.body.planCode },
      razorpayService
    );
    res.status(201).json(new ApiResponse(201, order, "Checkout order created"));
  }

  async function verifyPayment(req, res) {
    const result = await verifyCheckoutPayment(
      { user: req.user, ...req.body },
      razorpayService
    );
    res
      .status(200)
      .json(new ApiResponse(200, result, "Payment verified and subscription activated"));
  }

  async function failPayment(req, res) {
    const transaction = await recordCheckoutFailure({
      userId: req.user._id,
      ...req.body,
    });
    res
      .status(200)
      .json(new ApiResponse(200, { transaction }, "Checkout status recorded"));
  }

  async function cancelSubscription(req, res) {
    const subscription = await cancelUserSubscription(req.user._id);
    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          { subscription },
          "Subscription renewal cancelled. Access remains active until period end."
        )
      );
  }

  async function downgradeSubscription(req, res) {
    const subscription = await downgradeUserSubscription({
      userId: req.user._id,
      ...req.body,
    });
    res
      .status(200)
      .json(new ApiResponse(200, { subscription }, "Subscription downgrade updated"));
  }

  async function getTransactions(req, res) {
    const transactions = await getUserTransactions(req.user._id, req.query.limit);
    res
      .status(200)
      .json(new ApiResponse(200, { transactions }, "Transaction history retrieved"));
  }

  async function getInvoices(req, res) {
    const invoices = await getUserInvoices(req.user._id, req.query.limit);
    res.status(200).json(new ApiResponse(200, { invoices }, "Invoices retrieved"));
  }

  async function getInvoice(req, res) {
    const invoice = await getInvoiceByIdForUser(req.user._id, req.params.invoiceId);
    res.status(200).json(new ApiResponse(200, { invoice }, "Invoice retrieved"));
  }

  async function handleWebhook(req, res) {
    const signature = req.get("x-razorpay-signature");
    const eventId = req.get("x-razorpay-event-id");
    const rawBody = req.rawBody ?? JSON.stringify(req.body || {});

    const result = await processRazorpayWebhookEvent(
      {
        rawBody,
        payload: req.body,
        signature,
        eventId,
      },
      razorpayService
    );

    res.status(200).json(new ApiResponse(200, result, "Webhook processed"));
  }

  return {
    getPlans,
    getMySubscription,
    createOrder,
    verifyPayment,
    failPayment,
    handleWebhook,
    cancelSubscription,
    downgradeSubscription,
    getTransactions,
    getInvoices,
    getInvoice,
  };
}
