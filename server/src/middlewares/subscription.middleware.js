import { ensureSubscriptionAccess } from "../modules/subscriptions/subscription.service.js";

export function requireSubscription(minimumPlanCode = "free") {
  return async (req, _res, next) => {
    const subscription = await ensureSubscriptionAccess(req.user._id, minimumPlanCode);
    req.subscription = subscription;
    next();
  };
}
