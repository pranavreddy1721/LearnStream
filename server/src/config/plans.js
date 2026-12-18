export const PLAN_CODES = Object.freeze(["free", "bronze", "silver", "gold"]);

export const SUBSCRIPTION_STATUS = Object.freeze({
  ACTIVE: "active",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
});

export const PAYMENT_STATUS = Object.freeze({
  CREATED: "created",
  PAID: "paid",
  FAILED: "failed",
  CANCELLED: "cancelled",
});

export const DOWNLOAD_STATUS = Object.freeze({
  PENDING: "pending",
  IN_PROGRESS: "in_progress",
  COMPLETED: "completed",
  INTERRUPTED: "interrupted",
  FAILED: "failed",
});

export const DEFAULT_SUBSCRIPTION_PLANS = Object.freeze([
  {
    code: "free",
    name: "Free",
    tagline: "Start exploring foundational lessons at no cost.",
    tierRank: 0,
    priceInr: 0,
    amountPaise: 0,
    currency: "INR",
    durationDays: null,
    features: [
      "Access to Free tier courses",
      "480p standard video playback",
      "1 trusted device",
      "1 lesson download per day (UTC)",
    ],
    limits: {
      maxQuality: "480p",
      maxTrustedDevices: 1,
      dailyDownloads: 1,
      monthlyDownloads: 30,
      liveMentorshipMinutes: 0,
    },
    isActive: true,
  },
  {
    code: "bronze",
    name: "Bronze",
    tagline: "Essential access for consistent self-paced learners.",
    tierRank: 1,
    priceInr: 299,
    amountPaise: 29900,
    currency: "INR",
    durationDays: 30,
    features: [
      "Everything in Free, plus Bronze courses",
      "720p HD video playback",
      "Up to 2 trusted devices",
      "Up to 3 lesson downloads per day (UTC)",
    ],
    limits: {
      maxQuality: "720p",
      maxTrustedDevices: 2,
      dailyDownloads: 3,
      monthlyDownloads: 90,
      liveMentorshipMinutes: 0,
    },
    isActive: true,
  },
  {
    code: "silver",
    name: "Silver",
    tagline: "Full-stack mastery with higher-tier courses and mentorship.",
    tierRank: 2,
    priceInr: 599,
    amountPaise: 59900,
    currency: "INR",
    durationDays: 30,
    features: [
      "Everything in Bronze, plus Silver courses",
      "1080p Full HD video playback",
      "Up to 4 trusted devices",
      "Up to 10 downloads/day & 60 mins live mentorship (upcoming)",
    ],
    limits: {
      maxQuality: "1080p",
      maxTrustedDevices: 4,
      dailyDownloads: 10,
      monthlyDownloads: 300,
      liveMentorshipMinutes: 60,
    },
    isActive: true,
  },
  {
    code: "gold",
    name: "Gold",
    tagline: "All-access pass with priority limits and maximum device flexibility.",
    tierRank: 3,
    priceInr: 999,
    amountPaise: 99900,
    currency: "INR",
    durationDays: 30,
    features: [
      "Full access to Free, Bronze, Silver, and Gold courses",
      "Up to 4K adaptive video playback (when available)",
      "Up to 6 trusted devices",
      "Up to 25 downloads/day & 240 mins live mentorship (upcoming)",
    ],
    limits: {
      maxQuality: "4k",
      maxTrustedDevices: 6,
      dailyDownloads: 25,
      monthlyDownloads: 750,
      liveMentorshipMinutes: 240,
    },
    isActive: true,
  },
]);

const PLAN_BY_CODE = new Map(DEFAULT_SUBSCRIPTION_PLANS.map((plan) => [plan.code, plan]));

export function getDefaultPlanConfig(planCode) {
  return PLAN_BY_CODE.get(planCode) || PLAN_BY_CODE.get("free");
}

export function getPlanTierRank(planCode) {
  return getDefaultPlanConfig(planCode).tierRank;
}

export function hasPlanAccess(userPlanCode, requiredPlanCode = "free") {
  return getPlanTierRank(userPlanCode) >= getPlanTierRank(requiredPlanCode);
}

const QUALITY_RANK = Object.freeze({
  "360p": 360,
  "480p": 480,
  "720p": 720,
  "1080p": 1080,
  "1440p": 1440,
  "4k": 2160,
  "2160p": 2160,
});

export function getVideoQualityRank(quality) {
  if (!quality) {
    return null;
  }

  const normalized = String(quality).trim().toLowerCase();
  if (QUALITY_RANK[normalized] !== undefined) {
    return QUALITY_RANK[normalized];
  }

  const numericMatch = /^(\d{3,4})p$/.exec(normalized);
  return numericMatch ? Number(numericMatch[1]) : null;
}

export function isVideoQualityAllowed(requestedQuality, maxAllowedQuality = "480p") {
  const maxRank = getVideoQualityRank(maxAllowedQuality);
  const requestedRank = getVideoQualityRank(requestedQuality);
  if (maxRank === null || requestedRank === null) {
    return false;
  }
  return requestedRank <= maxRank;
}
