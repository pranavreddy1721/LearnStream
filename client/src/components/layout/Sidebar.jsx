import {
  ArrowUpRight,
  BookOpen,
  CreditCard,
  Crown,
  GraduationCap,
  HardDriveDownload,
  HelpCircle,
  LayoutDashboard,
  PlayCircle,
  Shield,
  ShieldAlert,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { useEffect } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/useAuth";
import { getInitials } from "@/utils/formatters";

const NAV_ITEMS = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, matchPaths: ["/dashboard"] },
  { label: "Courses", to: "/courses", icon: BookOpen, matchPaths: ["/courses"] },
  { label: "My Learning", to: "/my-learning", icon: GraduationCap, matchPaths: ["/my-learning"] },
  { label: "Downloads", to: "/downloads", icon: HardDriveDownload, matchPaths: ["/downloads"] },
  { label: "Meetings", to: "/meetings", icon: Video, matchPaths: ["/meetings"] },
  {
    label: "Billing & Plans",
    to: "/plans",
    icon: CreditCard,
    matchPaths: ["/plans", "/billing"],
  },
  { label: "Security", to: "/security", icon: Shield, matchPaths: ["/security"] },
  { label: "Help & Support", to: "/help", icon: HelpCircle, matchPaths: ["/help"] },
];

function isRouteActive(pathname, matchPaths) {
  return matchPaths.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function SidebarContent({ subscription, onNavigate, isMobile = false }) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  const currentPlanCode = subscription?.planCode || "free";
  const currentPlanName = subscription?.plan?.name || "Free";
  const isPaidTopTier = currentPlanCode === "gold";

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#0f1623]">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 px-5 dark:border-slate-800/90">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-white"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <PlayCircle className="h-4.5 w-4.5" />
          </span>
          <span>LearnStream</span>
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation drawer"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Sidebar navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(location.pathname, item.matchPaths);

          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition duration-150 ${
                active
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  active
                    ? "text-white"
                    : "text-slate-400 group-hover:text-slate-600 dark:text-slate-400 dark:group-hover:text-slate-200"
                }`}
              />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}

        {isAuthenticated && user?.role === "admin" ? (
          <div className="pt-3">
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Administration
            </p>
            <NavLink
              to="/admin/moderation"
              onClick={onNavigate}
              className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition duration-150 ${
                location.pathname.startsWith("/admin/moderation")
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
              }`}
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span className="truncate">Comment Moderation</span>
            </NavLink>
          </div>
        ) : null}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-slate-200/80 p-3 dark:border-slate-800/90">
        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-3.5 dark:border-indigo-500/20 dark:bg-indigo-500/10">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
              {isPaidTopTier ? <Crown className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {isAuthenticated
                  ? isPaidTopTier
                    ? `${currentPlanName} Member`
                    : `Upgrade from ${currentPlanName}`
                  : "Unlock Full Curriculum"}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {isPaidTopTier ? "4K quality & 25/day downloads" : "HD streams & higher quotas"}
              </p>
            </div>
          </div>

          <Link
            to={isPaidTopTier ? "/billing" : "/plans"}
            onClick={onNavigate}
            className="mt-2.5 flex w-full items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 dark:hover:bg-indigo-500"
          >
            <span>{isPaidTopTier ? "Manage Billing" : "Upgrade Plan"}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isAuthenticated ? (
          <Link
            to="/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-slate-700"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
              {getInitials(user?.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {user?.name}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {currentPlanName} Plan &middot; {user?.isEmailVerified ? "Verified" : "Pending OTP"}
              </p>
            </div>
          </Link>
        ) : (
          <Link
            to="/login"
            onClick={onNavigate}
            className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span>Sign in to account</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          </Link>
        )}
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile, subscription }) {
  useEffect(() => {
    if (!mobileOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        onCloseMobile();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside className="hidden border-r border-slate-200/80 dark:border-slate-800/90 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col">
        <SidebarContent subscription={subscription} />
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 shadow-xl dark:border-slate-800">
            <SidebarContent isMobile subscription={subscription} onNavigate={onCloseMobile} />
          </div>
        </div>
      ) : null}
    </>
  );
}
