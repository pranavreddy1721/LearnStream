import { DEFAULT_SUBSCRIPTION_PLANS } from "../../config/plans.js";
import { SubscriptionPlan } from "../../models/subscriptionPlan.model.js";

export async function seedSubscriptionPlans() {
  let createdCount = 0;

  for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
    const existing = await SubscriptionPlan.findOne({ code: plan.code });
    if (!existing) {
      await SubscriptionPlan.create(plan);
      createdCount += 1;
    } else if (
      existing.limits?.dailyDownloads === undefined ||
      existing.limits?.monthlyDownloads === undefined
    ) {
      existing.limits = plan.limits;
      existing.features = plan.features;
      await existing.save();
    }
  }

  return { seeded: createdCount > 0, createdCount };
}
