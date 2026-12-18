import axios from "axios";
import { ArrowDownCircle, Check, Crown, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/features/auth/useAuth";
import { extractApiError } from "@/services/api";
import {
  createSubscriptionOrder,
  downgradeSubscriptionRequest,
  fetchMySubscription,
  fetchSubscriptionPlans,
  loadRazorpayCheckoutScript,
  recordSubscriptionFailure,
  verifySubscriptionPayment,
} from "./subscriptions.api";

function formatPrice(priceInr) {
  if (priceInr === 0) return "Free";
  return `₹${priceInr}`;
}

const COMPARISON_ROWS = [
  {
    key: "maxQuality",
    label: "Max Video Quality",
    formatValue: (limits) => String(limits?.maxQuality || "—").toUpperCase(),
  },
  {
    key: "maxTrustedDevices",
    label: "Trusted Devices",
    formatValue: (limits) => `Up to ${limits?.maxTrustedDevices ?? 0}`,
  },
  {
    key: "dailyDownloads",
    label: "Daily Video Downloads",
    formatValue: (limits) => `${limits?.dailyDownloads ?? 0} / day`,
  },
  {
    key: "monthlyDownloads",
    label: "Monthly Video Downloads",
    formatValue: (limits) => `${limits?.monthlyDownloads ?? 0} / month`,
  },
  {
    key: "liveMentorshipMinutes",
    label: "Live Mentorship / Month (Upcoming)",
    formatValue: (limits) =>
      limits?.liveMentorshipMinutes === 0
        ? "Not included"
        : `${limits?.liveMentorshipMinutes ?? 0} mins (Upcoming)`,
  },
];

export function PlansPage() {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [latestInvoiceId, setLatestInvoiceId] = useState(null);
  const [busyPlanCode, setBusyPlanCode] = useState("");
  const [pendingDowngradePlan, setPendingDowngradePlan] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    const requests = [fetchSubscriptionPlans(controller.signal)];
    if (isAuthenticated && user?.isEmailVerified) {
      requests.push(fetchMySubscription(controller.signal));
    }

    Promise.all(requests)
      .then(([plansPayload, subPayload]) => {
        setPlans(plansPayload.data?.plans || []);
        setSubscription(subPayload?.data?.subscription || null);
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) return;
        setError(extractApiError(err, "Unable to load subscription plans").message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [isAuthenticated, user?.isEmailVerified]);

  const currentRank = subscription?.plan?.tierRank ?? 0;

  async function handleSubscribeOrUpgrade(plan) {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: "/plans" } });
      return;
    }
    if (!user?.isEmailVerified) {
      navigate("/verify-email", { state: { email: user.email, from: "/plans" } });
      return;
    }

    setError("");
    setSuccessMessage("");
    setLatestInvoiceId(null);
    setBusyPlanCode(plan.code);

    try {
      const orderPayload = await createSubscriptionOrder(plan.code);
      const order = orderPayload.data;

      const Razorpay = await loadRazorpayCheckoutScript();
      const checkout = new Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: "LearnStream (Test Mode)",
        description: `${plan.name} Subscription (${plan.durationDays} days)`,
        order_id: order.orderId,
        prefill: {
          name: user.name,
          email: user.email,
        },
        theme: { color: "#4f46e5" },
        handler: async (response) => {
          try {
            const verifyPayload = await verifySubscriptionPayment({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setSubscription(verifyPayload.data?.subscription || null);
            setLatestInvoiceId(verifyPayload.data?.invoice?._id || null);
            setSuccessMessage(
              `Successfully subscribed to ${plan.name}. Invoice ${
                verifyPayload.data?.invoice?.invoiceNumber || ""
              } generated.`
            );
          } catch (verifyErr) {
            setError(extractApiError(verifyErr, "Payment verification failed").message);
          } finally {
            setBusyPlanCode("");
          }
        },
        modal: {
          ondismiss: async () => {
            try {
              await recordSubscriptionFailure({
                razorpayOrderId: order.orderId,
                status: "cancelled",
                reason: "Checkout closed before payment completion",
              });
            } catch {
              // Ignore secondary cancellation logging error
            } finally {
              setBusyPlanCode("");
              setError("Checkout was cancelled before payment completed.");
            }
          },
        },
      });

      checkout.on("payment.failed", async (failureResponse) => {
        const description = failureResponse?.error?.description || "Payment failed in Test Mode";
        try {
          await recordSubscriptionFailure({
            razorpayOrderId: order.orderId,
            status: "failed",
            reason: description,
          });
        } catch {
          // Ignore secondary failure logging error
        } finally {
          setBusyPlanCode("");
          setError(description);
        }
      });

      checkout.open();
    } catch (err) {
      setError(extractApiError(err, "Unable to initiate Razorpay Test Mode checkout").message);
      setBusyPlanCode("");
    }
  }

  async function handleConfirmDowngrade(immediate) {
    if (!pendingDowngradePlan) return;

    setError("");
    setSuccessMessage("");
    setBusyPlanCode(pendingDowngradePlan.code);

    try {
      const payload = await downgradeSubscriptionRequest({
        planCode: pendingDowngradePlan.code,
        immediate,
      });
      setSubscription(payload.data?.subscription || null);
      setSuccessMessage(
        immediate
          ? `Downgraded immediately to ${pendingDowngradePlan.name}.`
          : `Scheduled downgrade to ${pendingDowngradePlan.name} at the end of your billing cycle.`
      );
      setPendingDowngradePlan(null);
    } catch (err) {
      setError(extractApiError(err, "Unable to process downgrade").message);
    } finally {
      setBusyPlanCode("");
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading subscription plans..." />
      </div>
    );
  }

  return (
    <section className="ls-enter space-y-8">
      <PageHeader
        eyebrow="Membership &amp; Quotas"
        title="Subscription Plans"
        icon={Crown}
        description="Choose a learning tier suited to your pace. Checkout runs in Razorpay Test Mode with server-side signature verification."
        actions={
          isAuthenticated && user?.isEmailVerified ? (
            <Link
              to="/billing"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Billing &amp; Invoices
            </Link>
          ) : null
        }
      />

      {error ? <Alert variant="error">{error}</Alert> : null}
      {successMessage ? (
        <Alert variant="success">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{successMessage}</span>
            {latestInvoiceId ? (
              <Link
                to="/billing"
                className="font-semibold text-emerald-800 underline underline-offset-4 dark:text-emerald-100"
              >
                View Invoice
              </Link>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {pendingDowngradePlan ? (
        <Alert variant="warning" title={`Downgrade to ${pendingDowngradePlan.name}`}>
          <div className="space-y-3">
            <p>
              Choose whether to switch to <strong>{pendingDowngradePlan.name}</strong> immediately
              or keep your current tier until the end of your billing period.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="danger"
                size="sm"
                loading={busyPlanCode === pendingDowngradePlan.code}
                onClick={() => handleConfirmDowngrade(true)}
              >
                Downgrade Immediately
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={busyPlanCode === pendingDowngradePlan.code}
                onClick={() => handleConfirmDowngrade(false)}
              >
                At Period End
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={Boolean(busyPlanCode)}
                onClick={() => setPendingDowngradePlan(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:gap-6 xl:grid-cols-4">
        {plans.map((plan) => {
          const isCurrent = subscription?.planCode === plan.code;
          const isHigher = plan.tierRank > currentRank;
          const isLower = Boolean(subscription) && plan.tierRank < currentRank;
          const isRecommended = plan.code === "silver";

          return (
            <div
              key={plan.code}
              className={`flex min-w-0 max-w-full flex-col justify-between rounded-xl border bg-white p-5 shadow-xs transition hover:-translate-y-0.5 dark:bg-slate-900/90 dark:shadow-none sm:p-6 ${
                isCurrent
                  ? "border-emerald-500 ring-1 ring-emerald-500/30"
                  : isRecommended
                    ? "border-indigo-500 ring-1 ring-indigo-500/30"
                    : "border-slate-200/90 dark:border-slate-800"
              }`}
            >
              <div className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {plan.name}
                  </h2>
                  {isCurrent ? (
                    <Badge variant="success">Current Plan</Badge>
                  ) : isRecommended ? (
                    <Badge variant="primary">
                      <Sparkles className="h-3 w-3" />
                      Recommended
                    </Badge>
                  ) : null}
                </div>

                <div className="flex items-baseline gap-1.5">
                  <p className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                    {formatPrice(plan.priceInr)}
                  </p>
                  {plan.priceInr > 0 ? (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      / {plan.durationDays || 30} days
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">forever</span>
                  )}
                </div>

                <p className="break-words text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {plan.tagline}
                </p>

                <ul className="space-y-2.5 border-t border-slate-200/80 pt-4 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex min-w-0 items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="min-w-0 break-words leading-relaxed">{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-6">
                {isCurrent ? (
                  <Button variant="secondary" disabled className="w-full">
                    {subscription?.cancelAtPeriodEnd ? "Active Until Period End" : "Active Plan"}
                  </Button>
                ) : isLower ? (
                  <Button
                    variant="secondary"
                    onClick={() => setPendingDowngradePlan(plan)}
                    disabled={Boolean(busyPlanCode)}
                    className="w-full"
                  >
                    <ArrowDownCircle className="h-4 w-4" />
                    Downgrade to {plan.name}
                  </Button>
                ) : plan.code === "free" ? (
                  <Button
                    variant="secondary"
                    onClick={() => navigate("/register")}
                    className="w-full"
                  >
                    Start Free
                  </Button>
                ) : (
                  <Button
                    variant={isRecommended ? "primary" : "secondary"}
                    loading={busyPlanCode === plan.code}
                    disabled={Boolean(busyPlanCode)}
                    onClick={() => handleSubscribeOrUpgrade(plan)}
                    className="w-full"
                  >
                    {subscription && subscription.planCode !== "free" && isHigher
                      ? `Upgrade to ${plan.name}`
                      : `Subscribe to ${plan.name}`}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {plans.length > 0 ? (
        <Card>
          <CardHeader
            title="Plan Limits Comparison"
            description="Configured playback, device, and daily offline download quotas by tier."
          />
          <CardBody>
            <div className="space-y-3 sm:hidden">
              {COMPARISON_ROWS.map((row) => (
                <div
                  key={row.key}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <p className="mb-2 font-semibold text-slate-800 dark:text-slate-200">
                    {row.label}
                  </p>
                  <dl className="grid grid-cols-2 gap-2">
                    {plans.map((plan) => (
                      <div
                        key={plan.code}
                        className="min-w-0 rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          {plan.name}
                        </dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {row.formatValue(plan.limits)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="pb-3 pr-4">Capability</th>
                    {plans.map((plan) => (
                      <th key={plan.code} className="pb-3 pr-4">
                        {plan.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-xs text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.key}>
                      <td className="py-3.5 pr-4 font-medium text-slate-900 dark:text-white">
                        {row.label}
                      </td>
                      {plans.map((plan) => (
                        <td key={plan.code} className="py-3.5 pr-4">
                          {row.formatValue(plan.limits)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </section>
  );
}
