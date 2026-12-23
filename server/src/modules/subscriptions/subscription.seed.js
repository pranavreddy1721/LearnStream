import { DEFAULT_SUBSCRIPTION_PLANS } from "../../config/plans.js";
import { SubscriptionPlan } from "../../models/subscriptionPlan.model.js";

export async function seedSubscriptionPlans() {
  const results = await Promise.all(
    DEFAULT_SUBSCRIPTION_PLANS.map(async (plan) => {
      const existing = await SubscriptionPlan.findOne({ code: plan.code });
      if (!existing) {
        await SubscriptionPlan.create(plan);
        return 1;
      }

      if (
        existing.limits?.dailyDownloads === undefined ||
        existing.limits?.monthlyDownloads === undefined
      ) {
        existing.limits = plan.limits;
        existing.features = plan.features;
        await existing.save();
      }
      return 0;
    })
  );

  const createdCount = results.reduce((sum, count) => sum + count, 0);
  return { seeded: createdCount > 0, createdCount };
}
