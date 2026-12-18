import {
  Activity,
  BookOpen,
  CreditCard,
  Database,
  HardDriveDownload,
  HelpCircle,
  Palette,
  RefreshCw,
  Shield,
  Video,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { PageHeader } from "@/components/common/PageHeader";
import { checkApiHealth } from "@/services/api";

const HELP_GUIDES = [
  {
    title: "Courses & Video Player",
    description:
      "Use keyboard shortcuts (Space/K play-pause, arrows seek, M mute, F fullscreen, T theater, P PiP, C captions). Progress saves automatically.",
    to: "/courses",
    cta: "Open Courses",
    icon: BookOpen,
  },
  {
    title: "Subscriptions & Test Billing",
    description:
      "Upgrade or downgrade between Free, Bronze, Silver, and Gold using Razorpay Test Mode with server-verified signatures and printable receipts.",
    to: "/plans",
    cta: "View Plans",
    icon: CreditCard,
  },
  {
    title: "Controlled Video Downloads",
    description:
      "Daily quotas depend on your active plan (Free: 1, Bronze: 3, Silver: 10, Gold: 25) and reset at 00:00 UTC. Retries do not consume extra quota.",
    to: "/downloads",
    cta: "Download Quota",
    icon: HardDriveDownload,
  },
  {
    title: "WebRTC Video Meetings",
    description:
      "Create instant 1-on-1 or small-group rooms with camera switching, screen sharing, chat, raise hand, and host moderation.",
    to: "/meetings",
    cta: "Meetings Lobby",
    icon: Video,
  },
  {
    title: "OTP & Trusted Device Security",
    description:
      "Unrecognized browsers prompt for a 6-digit email OTP. Manage trusted devices and review sign-in IP/browser logs anytime.",
    to: "/security",
    cta: "Security & Devices",
    icon: Shield,
  },
  {
    title: "Automatic IST Theme Schedule",
    description:
      "Automatic mode applies Light theme from 5:00 AM–11:59 AM IST and Dark theme from 12:00 PM–4:59 AM IST. Manual selection overrides and saves to MongoDB.",
    to: "/dashboard",
    cta: "Appearance Settings",
    icon: Palette,
  },
];

export function HelpPage() {
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    checkApiHealth(controller.signal)
      .then((data) => {
        setHealth(data);
        setHealthError("");
      })
      .catch((err) => {
        if (err.name === "CanceledError" || err.code === "ERR_CANCELED") return;
        setHealth(null);
        setHealthError(err.response?.data?.message || err.message || "Unable to reach API");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [tick]);

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Platform Guide"
        title="Help &amp; Support"
        icon={HelpCircle}
        description="Quick documentation for LearnStream features, security rules, and live platform diagnostics."
      />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {HELP_GUIDES.map((guide) => {
          const Icon = guide.icon;
          return (
            <Card key={guide.title} className="flex flex-col justify-between p-5">
              <div className="space-y-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {guide.title}
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {guide.description}
                </p>
              </div>
              <div className="pt-4">
                <Link
                  to={guide.to}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  {guide.cta} &rarr;
                </Link>
              </div>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader
          icon={Activity}
          title="System Health Diagnostics"
          description="Live API and MongoDB connection status."
          actions={
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                setTick((n) => n + 1);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          }
        />
        <CardBody>
          {healthError ? (
            <p className="text-xs text-rose-600 dark:text-rose-300">
              Backend unreachable: {healthError}
            </p>
          ) : health ? (
            <dl className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  API Status
                </dt>
                <dd className="mt-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {health.status}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Database className="h-3.5 w-3.5" />
                  MongoDB
                </dt>
                <dd className="mt-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {health.database}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Environment
                </dt>
                <dd className="mt-1 text-sm font-semibold capitalize text-slate-800 dark:text-slate-200">
                  {health.environment}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">Checking backend health...</p>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
