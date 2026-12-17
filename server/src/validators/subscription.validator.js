import { z } from "zod";

export const createCheckoutOrderSchema = z.object({
  planCode: z.enum(["bronze", "silver", "gold"], {
    error: "Please select a paid subscription plan (bronze, silver, or gold)",
  }),
});

export const verifyCheckoutPaymentSchema = z.object({
  razorpayOrderId: z
    .string({ error: "razorpayOrderId is required" })
    .trim()
    .min(1, "razorpayOrderId is required"),
  razorpayPaymentId: z
    .string({ error: "razorpayPaymentId is required" })
    .trim()
    .min(1, "razorpayPaymentId is required"),
  razorpaySignature: z
    .string({ error: "razorpaySignature is required" })
    .trim()
    .min(1, "razorpaySignature is required"),
});

export const failCheckoutPaymentSchema = z.object({
  razorpayOrderId: z
    .string({ error: "razorpayOrderId is required" })
    .trim()
    .min(1, "razorpayOrderId is required"),
  status: z.enum(["failed", "cancelled"]).default("cancelled"),
  reason: z.string().trim().max(250).optional(),
});

export const downgradeSubscriptionSchema = z.object({
  planCode: z.enum(["free", "bronze", "silver"], {
    error: "Target downgrade planCode is required",
  }),
  immediate: z.boolean().optional().default(false),
});
