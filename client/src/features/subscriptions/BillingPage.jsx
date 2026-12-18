import axios from "axios";
import { CreditCard, FileText, Printer, Receipt, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { extractApiError } from "@/services/api";
import {
  cancelSubscriptionRequest,
  downgradeSubscriptionRequest,
  fetchInvoiceById,
  fetchInvoices,
  fetchMySubscription,
  fetchTransactions,
} from "./subscriptions.api";

const TX_BADGE_VARIANT = {
  paid: "success",
  created: "warning",
  failed: "danger",
  cancelled: "neutral",
};

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export function BillingPage() {
  const [subscription, setSubscription] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetchMySubscription(controller.signal),
      fetchTransactions(20, controller.signal),
      fetchInvoices(20, controller.signal),
    ])
      .then(([subPayload, txPayload, invPayload]) => {
        setSubscription(subPayload.data?.subscription || null);
        setTransactions(txPayload.data?.transactions || []);
        setInvoices(invPayload.data?.invoices || []);
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) return;
        setError(extractApiError(err, "Unable to load billing information").message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [refreshTick]);

  function handleRefresh() {
    setLoading(true);
    setError("");
    setFeedback("");
    setRefreshTick((tick) => tick + 1);
  }

  async function handleCancelRenewal() {
    setError("");
    setFeedback("");
    setActionBusy(true);
    try {
      const payload = await cancelSubscriptionRequest();
      setSubscription(payload.data?.subscription || null);
      setConfirmCancel(false);
      setFeedback("Subscription renewal cancelled. Your paid access remains active until expiry.");
    } catch (err) {
      setError(extractApiError(err, "Unable to cancel subscription").message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleImmediateFreeDowngrade() {
    setError("");
    setFeedback("");
    setActionBusy(true);
    try {
      const payload = await downgradeSubscriptionRequest({ planCode: "free", immediate: true });
      setSubscription(payload.data?.subscription || null);
      setConfirmCancel(false);
      setFeedback("Downgraded immediately to the Free plan.");
    } catch (err) {
      setError(extractApiError(err, "Unable to downgrade to Free").message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleViewInvoice(invoiceId) {
    setError("");
    try {
      const payload = await fetchInvoiceById(invoiceId);
      setSelectedInvoice(payload.data?.invoice || null);
    } catch (err) {
      setError(extractApiError(err, "Unable to load invoice details").message);
    }
  }

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Payments &amp; Invoices"
        title="Billing &amp; Subscriptions"
        icon={CreditCard}
        description="Manage your active tier, review Razorpay Test Mode transactions, and inspect generated invoices."
        actions={
          <>
            <Link
              to="/plans"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 dark:hover:bg-indigo-500"
            >
              Change Plan
            </Link>
            <Button variant="secondary" onClick={handleRefresh} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {error ? <Alert variant="error">{error}</Alert> : null}
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}

      {loading ? (
        <Card className="flex min-h-[220px] items-center justify-center">
          <Spinner label="Loading subscription and billing records..." />
        </Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800 sm:px-6">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Current Plan
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {subscription?.plan?.name || "Free"}
                  </h2>
                  <Badge variant="success" className="capitalize">
                    {subscription?.status || "active"}
                  </Badge>
                  {subscription?.cancelAtPeriodEnd ? (
                    <Badge variant="warning">Ends at period expiry</Badge>
                  ) : null}
                </div>
                {subscription?.lastExpiredPlanCode && subscription?.planCode === "free" ? (
                  <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
                    Your previous {subscription.lastExpiredPlanCode} plan expired on{" "}
                    {formatDate(subscription.expiredAt)} and automatically downgraded to Free.
                  </p>
                ) : null}
              </div>

              {subscription?.planCode !== "free" ? (
                confirmCancel ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {!subscription?.cancelAtPeriodEnd ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={actionBusy}
                        onClick={handleCancelRenewal}
                      >
                        Cancel at Period End
                      </Button>
                    ) : null}
                    <Button
                      variant="danger"
                      size="sm"
                      loading={actionBusy}
                      onClick={handleImmediateFreeDowngrade}
                    >
                      Downgrade to Free Now
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => setConfirmCancel(false)}
                    >
                      Keep Plan
                    </Button>
                  </div>
                ) : (
                  <Button variant="danger" size="sm" onClick={() => setConfirmCancel(true)}>
                    Cancel / Downgrade
                  </Button>
                )
              ) : null}
            </div>

            <CardBody>
              <dl className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Started
                  </dt>
                  <dd className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                    {formatDate(subscription?.startedAt)}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Expires
                  </dt>
                  <dd className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                    {subscription?.expiresAt ? formatDate(subscription.expiresAt) : "No expiry"}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <dt className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Playback Tier
                  </dt>
                  <dd className="mt-1 text-xs font-semibold uppercase text-indigo-600 dark:text-indigo-400">
                    {subscription?.plan?.limits?.maxQuality || "480p"}
                  </dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          {selectedInvoice ? (
            <Card className="border-indigo-400 dark:border-indigo-500/40">
              <CardHeader
                icon={Receipt}
                title={`Invoice ${selectedInvoice.invoiceNumber}`}
                description={selectedInvoice.paymentModeLabel}
                actions={
                  <>
                    <Button variant="secondary" size="sm" onClick={() => window.print()}>
                      <Printer className="h-3.5 w-3.5" />
                      Print Receipt
                    </Button>
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(null)}
                      aria-label="Close invoice preview"
                      className="rounded-lg border border-slate-300 p-1.5 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </>
                }
              />
              <CardBody className="space-y-4">
                <div className="grid gap-4 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium text-slate-500 dark:text-slate-400">Billed To</p>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {selectedInvoice.customerName}
                    </p>
                    <p className="break-all">{selectedInvoice.customerEmail}</p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium text-slate-500 dark:text-slate-400">
                      Gateway Reference
                    </p>
                    <p className="break-all font-mono text-slate-600 dark:text-slate-400">
                      Order: {selectedInvoice.razorpayOrderId}
                    </p>
                    <p className="break-all font-mono text-slate-600 dark:text-slate-400">
                      Payment: {selectedInvoice.razorpayPaymentId}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-950/60">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">
                      LearnStream {selectedInvoice.planName} Plan (30 days)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(selectedInvoice.billingPeriodStart)} &rarr;{" "}
                      {formatDate(selectedInvoice.billingPeriodEnd)}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    ₹{selectedInvoice.totalInr} {selectedInvoice.currency}
                  </p>
                </div>
              </CardBody>
            </Card>
          ) : null}

          <Card>
            <CardHeader icon={FileText} title={`Invoices (${invoices.length})`} />
            <CardBody>
              {invoices.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No invoices generated yet"
                  description="Invoices appear automatically after completing a Razorpay Test Mode subscription checkout."
                />
              ) : (
                <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {invoices.map((inv) => (
                    <li
                      key={inv._id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="space-y-0.5 text-xs">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {inv.invoiceNumber} &middot; {inv.planName} Plan
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          Issued {formatDate(inv.issuedAt)} &middot; ₹{inv.totalInr} {inv.currency}
                        </p>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => handleViewInvoice(inv._id)}>
                        View Receipt
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={`Transaction History (${transactions.length})`} />
            <CardBody>
              {transactions.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="No payment transactions yet"
                  description="Initiated and completed Razorpay Test Mode payments will be logged here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="pb-3 pr-4">Date</th>
                        <th className="pb-3 pr-4">Plan</th>
                        <th className="pb-3 pr-4">Amount</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3">Order / Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 text-xs text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                      {transactions.map((tx) => (
                        <tr key={tx._id}>
                          <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">
                            {formatDate(tx.createdAt)}
                          </td>
                          <td className="py-3 pr-4 font-medium capitalize text-slate-900 dark:text-white">
                            {tx.planCode}
                          </td>
                          <td className="py-3 pr-4 font-medium tabular-nums">
                            ₹{(tx.amountPaise / 100).toFixed(0)} {tx.currency}
                          </td>
                          <td className="py-3 pr-4">
                            <Badge variant={TX_BADGE_VARIANT[tx.status] || "neutral"} size="sm" className="capitalize">
                              {tx.status}
                            </Badge>
                          </td>
                          <td className="py-3 font-mono text-slate-500 dark:text-slate-400">
                            <span>{tx.razorpayOrderId}</span>
                            {tx.failureReason ? (
                              <span className="block font-sans text-rose-600 dark:text-rose-300">
                                {tx.failureReason}
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </section>
  );
}
