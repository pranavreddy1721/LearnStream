import {
  Bell,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  Search,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/features/auth/useAuth";
import { ThemeSwitcher } from "@/features/theme/ThemeSwitcher";

function getInitials(name) {
  return String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export function Topbar({
  onOpenMobileMenu,
  subscription = null,
  minimal = false,
}) {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const urlSearch = searchParams.get("search") || "";
  const [searchValue, setSearchValue] = useState(urlSearch);
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const profileRef = useRef(null);
  const notifRef = useRef(null);

  if (urlSearch !== prevUrlSearch) {
    setPrevUrlSearch(urlSearch);
    setSearchValue(urlSearch);
  }

  useEffect(() => {
    if (!profileOpen && !notificationsOpen) {
      return undefined;
    }

    function handleClickOutside(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotificationsOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        setNotificationsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileOpen, notificationsOpen]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    const trimmed = searchValue.trim();
    navigate(trimmed ? `/courses?search=${encodeURIComponent(trimmed)}` : "/courses");
  }

  async function handleLogout() {
    setProfileOpen(false);
    await logout();
    navigate("/login", { replace: true });
  }

  const notifications = [];
  if (isAuthenticated && !user?.isEmailVerified) {
    notifications.push({
      id: "verify-email",
      title: "Verify your email address",
      description: "Complete 6-digit OTP verification to unlock courses, downloads, and meetings.",
      to: "/verify-email",
      tone: "warning",
    });
  }
  if (subscription?.cancelAtPeriodEnd) {
    notifications.push({
      id: "sub-cancel",
      title: "Subscription cancellation scheduled",
      description: `Your ${subscription.plan?.name || subscription.planCode} plan remains active until expiry.`,
      to: "/billing",
      tone: "warning",
    });
  }
  if (
    subscription?.lastExpiredPlanCode &&
    subscription?.planCode === "free" &&
    subscription?.expiredAt
  ) {
    notifications.push({
      id: "sub-expired",
      title: "Previous plan expired",
      description: `Auto-downgraded from ${subscription.lastExpiredPlanCode} to Free.`,
      to: "/plans",
      tone: "info",
    });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#0f1623]/95">
      <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          {!minimal ? (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Toggle navigation menu"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          ) : (
            <Link
              to="/"
              className="flex min-w-0 items-center gap-2 text-sm font-bold tracking-tight text-slate-900 dark:text-white sm:text-base"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <PlayCircle className="h-4.5 w-4.5" />
              </span>
              <span className="truncate">LearnStream</span>
            </Link>
          )}

          {!minimal ? (
            <form onSubmit={handleSearchSubmit} className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Search for courses, topics, or instructors..."
                aria-label="Search for courses, topics, or instructors"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-800 dark:bg-slate-900/90 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-950"
              />
            </form>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {minimal ? (
            <nav className="hidden items-center gap-3 pr-2 text-sm font-medium text-slate-600 dark:text-slate-300 sm:flex">
              <Link to="/courses" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Courses
              </Link>
              <Link to="/plans" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Plans
              </Link>
            </nav>
          ) : null}

          {isAuthenticated ? (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 ? (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-indigo-600" />
                ) : null}
              </button>

              {notificationsOpen ? (
                <div className="absolute right-0 mt-2 w-[calc(100vw-2rem)] max-w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Notifications
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {notifications.length} active
                  </span>
                </div>
                {notifications.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    You&apos;re all caught up.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {notifications.map((note) => (
                      <li key={note.id}>
                        <Link
                          to={note.to}
                          onClick={() => setNotificationsOpen(false)}
                          className="block rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 text-xs transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {note.title}
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                            {note.description}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              ) : null}
            </div>
          ) : null}

          <ThemeSwitcher compact />

          {isAuthenticated ? (
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                  {getInitials(user?.name)}
                </span>
                <span className="hidden max-w-[115px] truncate sm:inline">{user?.name}</span>
                <ChevronDown
                  className={`hidden h-3.5 w-3.5 text-slate-400 transition-transform sm:inline ${
                    profileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {profileOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 origin-top-right rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {user?.name}
                      </p>
                      <Badge variant={user?.isEmailVerified ? "success" : "warning"} size="sm">
                        {user?.isEmailVerified ? "Verified" : "Unverified"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {user?.email}
                    </p>
                  </div>

                  <div className="py-1">
                    <Link
                      to="/dashboard"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <LayoutDashboard className="h-4 w-4 text-slate-400" />
                      Dashboard
                    </Link>

                    {user?.isEmailVerified ? (
                      <>
                        <Link
                          to="/billing"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <CreditCard className="h-4 w-4 text-slate-400" />
                          Billing &amp; Invoices
                        </Link>
                        <Link
                          to="/security"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Shield className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                          Security &amp; Devices
                        </Link>
                        {user?.role === "admin" ? (
                          <Link
                            to="/admin/moderation"
                            role="menuitem"
                            onClick={() => setProfileOpen(false)}
                            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-amber-700 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/10"
                          >
                            <ShieldAlert className="h-4 w-4" />
                            Admin Moderation
                          </Link>
                        ) : null}
                      </>
                    ) : (
                      <Link
                        to="/verify-email"
                        role="menuitem"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-amber-700 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/10"
                      >
                        <ShieldAlert className="h-4 w-4" />
                        Verify Email Address
                      </Link>
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:text-sm"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="hidden rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 sm:inline-block sm:text-sm"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
