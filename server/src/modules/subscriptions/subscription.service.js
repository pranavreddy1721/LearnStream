import crypto from "node:crypto";
import mongoose from "mongoose";
import {
  getDefaultPlanConfig,
  getPlanTierRank,
  hasPlanAccess,
  PAYMENT_STATUS,
  SUBSCRIPTION_STATUS,
} from "../../config/plans.js";
import { Invoice } from "../../models/invoice.model.js";
import { PaymentTransaction } from "../../models/paymentTransaction.model.js";
import { SubscriptionPlan } from "../../models/subscriptionPlan.model.js";
import { User } from "../../models/user.model.js";
import { UserSubscription } from "../../models/userSubscription.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { seedSubscriptionPlans } from "./subscription.seed.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function generateInvoiceNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `LS-INV-${datePart}-${suffix}`;
}

async function getPlanByCode(planCode) {
  let plan = await SubscriptionPlan.findOne({ code: planCode, isActive: true });
  if (!plan) {
    await seedSubscriptionPlans();
    plan = await SubscriptionPlan.findOne({ code: planCode, isActive: true });
  }

  return plan ? plan.toJSON() : getDefaultPlanConfig(planCode);
}

export async function listSubscriptionPlans() {
  let plans = await SubscriptionPlan.find({ isActive: true }).sort({ tierRank: 1 });
  if (plans.length === 0) {
    await seedSubscriptionPlans();
    plans = await SubscriptionPlan.find({ isActive: true }).sort({ tierRank: 1 });
  }

  return plans.map((plan) => plan.toJSON());
}

export async function resolveEffectiveSubscription(userId) {
  let subscription = await UserSubscription.findOne({ userId });

  if (!subscription) {
    subscription = await UserSubscription.findOneAndUpdate(
      { userId },
      {
        $setOnInsert: {
          userId,
          planCode: "free",
          status: SUBSCRIPTION_STATUS.ACTIVE,
          startedAt: new Date(),
          expiresAt: null,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
  }

  // Automatically downgrade expired paid plans back to Free on read/access
  if (
    subscription.planCode !== "free" &&
    subscription.expiresAt &&
    subscription.expiresAt.getTime() <= Date.now()
  ) {
    const expiredPlan = subscription.planCode;
    const expiredAt = subscription.expiresAt;

    subscription.lastExpiredPlanCode = expiredPlan;
    subscription.expiredAt = expiredAt;
    subscription.planCode = "free";
    subscription.status = SUBSCRIPTION_STATUS.ACTIVE;
    subscription.startedAt = new Date();
    subscription.expiresAt = null;
    subscription.cancelAtPeriodEnd = false;
    subscription.cancelledAt = null;
    subscription.scheduledDowngradePlanCode = null;
    await subscription.save();
  }

  const plan = await getPlanByCode(subscription.planCode);
  return {
    ...subscription.toJSON(),
    plan,
  };
}

export async function ensureSubscriptionAccess(userId, requiredPlanCode = "free") {
  const effective = await resolveEffectiveSubscription(userId);
  if (!hasPlanAccess(effective.planCode, requiredPlanCode)) {
    const requiredPlan = getDefaultPlanConfig(requiredPlanCode);
    throw new ApiError(
      403,
      `This content requires a ${requiredPlan.name} subscription or higher`,
      [
        {
          requiredPlan: requiredPlanCode,
          currentPlan: effective.planCode,
        },
      ]
    );
  }
  return effective;
}

export async function createCheckoutOrder({ userId, planCode }, razorpayService) {
  const plan = await getPlanByCode(planCode);
  if (!plan || plan.code === "free" || plan.amountPaise <= 0) {
    throw new ApiError(400, "Please select a paid subscription plan");
  }

  const currentSub = await resolveEffectiveSubscription(userId);
  const currentRank = getPlanTierRank(currentSub.planCode);
  const targetRank = getPlanTierRank(plan.code);

  if (currentSub.planCode === plan.code && !currentSub.cancelAtPeriodEnd) {
    throw new ApiError(400, `You are already subscribed to the ${plan.name} plan`);
  }

  if (currentRank > targetRank) {
    throw new ApiError(
      400,
      `You are currently on ${currentSub.plan.name}. Use downgrade to switch to ${plan.name}.`
    );
  }

  const receipt = `ls_${userId.toString().slice(-8)}_${Date.now().toString(36)}`;
  const order = await razorpayService.createOrder({
    amountPaise: plan.amountPaise,
    currency: plan.currency,
    receipt,
    notes: {
      userId: userId.toString(),
      planCode: plan.code,
    },
  });

  await PaymentTransaction.create({
    userId,
    planCode: plan.code,
    amountPaise: order.amountPaise,
    currency: order.currency,
    gateway: "razorpay_test",
    razorpayOrderId: order.orderId,
    status: PAYMENT_STATUS.CREATED,
  });

  return {
    orderId: order.orderId,
    amountPaise: order.amountPaise,
    currency: order.currency,
    keyId: order.keyId,
    plan,
  };
}

async function activateSubscriptionAndInvoice({ tx, user, now = new Date() }) {
  const plan = await getPlanByCode(tx.planCode);
  const durationDays = plan.durationDays || 30;
  const paidAt = tx.paidAt || now;
  const expiresAt = new Date(paidAt.getTime() + durationDays * MS_PER_DAY);

  const customer =
    user || (await User.findById(tx.userId).select("name email").lean()) || {
      _id: tx.userId,
      name: "LearnStream Learner",
      email: "learner@learnstream.local",
    };

  await UserSubscription.findOneAndUpdate(
    { userId: tx.userId },
    {
      $set: {
        planCode: plan.code,
        status: SUBSCRIPTION_STATUS.ACTIVE,
        startedAt: paidAt,
        expiresAt,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        scheduledDowngradePlanCode: null,
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  let invoice;
  try {
    invoice = await Invoice.findOneAndUpdate(
      { transactionId: tx._id },
      {
        $setOnInsert: {
          invoiceNumber: generateInvoiceNumber(),
          userId: tx.userId,
          transactionId: tx._id,
          planCode: plan.code,
          planName: plan.name,
          customerName: customer.name,
          customerEmail: customer.email,
          billingPeriodStart: paidAt,
          billingPeriodEnd: expiresAt,
          subtotalInr: plan.priceInr,
          taxInr: 0,
          totalInr: plan.priceInr,
          currency: plan.currency,
          paymentModeLabel: "Razorpay (Test Mode)",
          razorpayOrderId: tx.razorpayOrderId,
          razorpayPaymentId: tx.razorpayPaymentId,
          issuedAt: now,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
  } catch (error) {
    if (error?.code === 11000) {
      invoice = await Invoice.findOne({ transactionId: tx._id });
    } else {
      throw error;
    }
  }

  const subscription = await resolveEffectiveSubscription(tx.userId);
  return { subscription, invoice };
}

export async function verifyCheckoutPayment(
  { user, razorpayOrderId, razorpayPaymentId, razorpaySignature },
  razorpayService
) {
  const existingTx = await PaymentTransaction.findOne({
    razorpayOrderId,
    userId: user._id,
  });

  if (!existingTx) {
    throw new ApiError(404, "Payment order not found");
  }

  // Idempotent return if the same verified payment is submitted twice (or already captured via webhook)
  if (
    existingTx.status === PAYMENT_STATUS.PAID &&
    existingTx.razorpayPaymentId === razorpayPaymentId
  ) {
    const { subscription, invoice } = await activateSubscriptionAndInvoice({
      tx: existingTx,
      user,
    });

    return {
      alreadyProcessed: true,
      subscription,
      transaction: existingTx.toJSON(),
      invoice: invoice ? invoice.toJSON() : null,
    };
  }

  if (existingTx.status === PAYMENT_STATUS.PAID) {
    throw new ApiError(409, "This order has already been paid");
  }

  const paymentIdUsedElsewhere = await PaymentTransaction.exists({
    razorpayPaymentId,
    _id: { $ne: existingTx._id },
  });
  if (paymentIdUsedElsewhere) {
    throw new ApiError(409, "Duplicate payment reference detected");
  }

  const isSignatureValid = razorpayService.verifyPaymentSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  if (!isSignatureValid) {
    await PaymentTransaction.findOneAndUpdate(
      { _id: existingTx._id, status: PAYMENT_STATUS.CREATED },
      {
        $set: {
          status: PAYMENT_STATUS.FAILED,
          failureReason: "Invalid payment signature",
        },
      }
    );
    throw new ApiError(400, "Payment signature verification failed");
  }

  const now = new Date();
  const claimedTx = await PaymentTransaction.findOneAndUpdate(
    {
      _id: existingTx._id,
      status: { $in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.FAILED] },
    },
    {
      $set: {
        status: PAYMENT_STATUS.PAID,
        razorpayPaymentId,
        failureReason: null,
        paidAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!claimedTx) {
    const refreshed = await PaymentTransaction.findById(existingTx._id);
    if (
      refreshed?.status === PAYMENT_STATUS.PAID &&
      refreshed.razorpayPaymentId === razorpayPaymentId
    ) {
      const { subscription, invoice } = await activateSubscriptionAndInvoice({
        tx: refreshed,
        user,
      });
      return {
        alreadyProcessed: true,
        subscription,
        transaction: refreshed.toJSON(),
        invoice: invoice ? invoice.toJSON() : null,
      };
    }
    throw new ApiError(409, "Payment order is no longer pending verification");
  }

  const { subscription, invoice } = await activateSubscriptionAndInvoice({
    tx: claimedTx,
    user,
    now,
  });

  return {
    alreadyProcessed: false,
    subscription,
    transaction: claimedTx.toJSON(),
    invoice: invoice.toJSON(),
  };
}

export async function processRazorpayWebhookEvent(
  { rawBody, payload, signature, eventId },
  razorpayService
) {
  if (!signature) {
    throw new ApiError(401, "Missing Razorpay webhook signature");
  }

  const isValid = razorpayService.verifyWebhookSignature({ rawBody, signature });
  if (!isValid) {
    throw new ApiError(401, "Invalid Razorpay webhook signature");
  }

  const eventType = String(payload?.event || "").trim();
  const paymentEntity = payload?.payload?.payment?.entity || null;
  const orderEntity = payload?.payload?.order?.entity || null;
  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || "";
  const razorpayPaymentId = paymentEntity?.id || "";

  if (!eventType || !razorpayOrderId) {
    return { processed: false, ignored: true, reason: "unsupported_payload", eventType };
  }

  const existingTx = await PaymentTransaction.findOne({ razorpayOrderId }).select(
    "+processedWebhookEvents"
  );
  if (!existingTx) {
    return { processed: false, ignored: true, reason: "order_not_found", eventType };
  }

  const dedupeKey =
    String(eventId || "").trim() ||
    crypto
      .createHash("sha256")
      .update(`${eventType}|${razorpayOrderId}|${razorpayPaymentId}|${payload?.created_at || ""}`)
      .digest("hex");

  if ((existingTx.processedWebhookEvents || []).includes(dedupeKey)) {
    return {
      processed: false,
      duplicate: true,
      eventType,
      razorpayOrderId,
    };
  }

  if (eventType === "payment.captured" || eventType === "order.paid") {
    if (!razorpayPaymentId) {
      return { processed: false, ignored: true, reason: "missing_payment_id", eventType };
    }

    const expectedAmount = paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount;
    if (typeof expectedAmount === "number" && expectedAmount !== existingTx.amountPaise) {
      throw new ApiError(409, "Webhook payment amount mismatch");
    }

    const paymentIdUsedElsewhere = await PaymentTransaction.exists({
      razorpayPaymentId,
      _id: { $ne: existingTx._id },
    });
    if (paymentIdUsedElsewhere) {
      throw new ApiError(409, "Duplicate payment reference detected");
    }

    const now = new Date();
    const updatedTx = await PaymentTransaction.findOneAndUpdate(
      {
        _id: existingTx._id,
        processedWebhookEvents: { $ne: dedupeKey },
        $or: [
          { status: { $in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.FAILED, PAYMENT_STATUS.CANCELLED] } },
          { status: PAYMENT_STATUS.PAID, razorpayPaymentId },
        ],
      },
      {
        $set: {
          status: PAYMENT_STATUS.PAID,
          razorpayPaymentId,
          failureReason: null,
          paidAt: existingTx.paidAt || now,
          lastWebhookEventAt: now,
        },
        $addToSet: { processedWebhookEvents: dedupeKey },
      },
      { returnDocument: "after" }
    );

    if (!updatedTx) {
      return { processed: false, duplicate: true, eventType, razorpayOrderId };
    }

    const { subscription, invoice } = await activateSubscriptionAndInvoice({
      tx: updatedTx,
      now,
    });

    return {
      processed: true,
      duplicate: false,
      eventType,
      razorpayOrderId,
      subscriptionId: subscription.id || subscription._id,
      invoiceId: invoice?._id?.toString() || null,
    };
  }

  if (eventType === "payment.failed") {
    const now = new Date();
    const reason =
      paymentEntity?.error_description || paymentEntity?.error_reason || "Payment failed via gateway";

    // Never downgrade an already-paid order if a failure webhook arrives out of order
    await PaymentTransaction.updateOne(
      {
        _id: existingTx._id,
        processedWebhookEvents: { $ne: dedupeKey },
        status: PAYMENT_STATUS.CREATED,
      },
      {
        $set: {
          status: PAYMENT_STATUS.FAILED,
          failureReason: reason,
          lastWebhookEventAt: now,
        },
        $addToSet: { processedWebhookEvents: dedupeKey },
      }
    );

    await PaymentTransaction.updateOne(
      { _id: existingTx._id, processedWebhookEvents: { $ne: dedupeKey } },
      { $addToSet: { processedWebhookEvents: dedupeKey }, $set: { lastWebhookEventAt: now } }
    );

    return { processed: true, duplicate: false, eventType, razorpayOrderId };
  }

  return { processed: false, ignored: true, reason: "unhandled_event_type", eventType };
}

export async function recordCheckoutFailure({ userId, razorpayOrderId, status, reason }) {
  const tx = await PaymentTransaction.findOneAndUpdate(
    {
      razorpayOrderId,
      userId,
      status: PAYMENT_STATUS.CREATED,
    },
    {
      $set: {
        status,
        failureReason: reason || (status === "cancelled" ? "Cancelled by user" : "Payment failed"),
      },
    },
    { returnDocument: "after" }
  );

  if (!tx) {
    const existing = await PaymentTransaction.findOne({ razorpayOrderId, userId });
    if (!existing) {
      throw new ApiError(404, "Payment order not found");
    }
    return existing.toJSON();
  }

  return tx.toJSON();
}

export async function cancelUserSubscription(userId) {
  const effective = await resolveEffectiveSubscription(userId);
  if (effective.planCode === "free") {
    throw new ApiError(400, "You are currently on the Free plan");
  }

  if (effective.cancelAtPeriodEnd) {
    return effective;
  }

  await UserSubscription.updateOne(
    { userId },
    {
      $set: {
        cancelAtPeriodEnd: true,
        cancelledAt: new Date(),
        scheduledDowngradePlanCode: "free",
      },
    }
  );

  return resolveEffectiveSubscription(userId);
}

export async function downgradeUserSubscription({ userId, planCode, immediate = false }) {
  const effective = await resolveEffectiveSubscription(userId);
  const currentRank = getPlanTierRank(effective.planCode);
  const targetRank = getPlanTierRank(planCode);

  if (targetRank >= currentRank) {
    throw new ApiError(400, "Target plan must be lower than your current subscription tier");
  }

  if (immediate) {
    await UserSubscription.updateOne(
      { userId },
      {
        $set: {
          planCode,
          status: SUBSCRIPTION_STATUS.ACTIVE,
          ...(planCode === "free" ? { startedAt: new Date(), expiresAt: null } : {}),
          cancelAtPeriodEnd: false,
          cancelledAt: new Date(),
          scheduledDowngradePlanCode: null,
        },
      }
    );
  } else {
    await UserSubscription.updateOne(
      { userId },
      {
        $set: {
          cancelAtPeriodEnd: true,
          cancelledAt: new Date(),
          scheduledDowngradePlanCode: planCode,
        },
      }
    );
  }

  return resolveEffectiveSubscription(userId);
}

export async function getUserTransactions(userId, limitParam = 20) {
  const parsed = Number(limitParam);
  const limit = Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 50) : 20;

  const transactions = await PaymentTransaction.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit);
  return transactions.map((tx) => tx.toJSON());
}

export async function getUserInvoices(userId, limitParam = 20) {
  const parsed = Number(limitParam);
  const limit = Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 50) : 20;

  const invoices = await Invoice.find({ userId }).sort({ issuedAt: -1 }).limit(limit);
  return invoices.map((inv) => inv.toJSON());
}

export async function getInvoiceByIdForUser(userId, invoiceId) {
  if (!mongoose.isValidObjectId(invoiceId)) {
    throw new ApiError(400, "Invalid invoice ID");
  }

  const invoice = await Invoice.findOne({ _id: invoiceId, userId });
  if (!invoice) {
    throw new ApiError(404, "Invoice not found");
  }

  return invoice.toJSON();
}
