import axios from "axios";
import { PlayCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/useAuth";
import { fetchMySubscription } from "@/features/subscriptions/subscriptions.api";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

const AUTH_FOCUSED_PATHS = new Set([
  "/login",
  "/register",
  "/verify-email",
  "/verify-login-otp",
  "/forgot-password",
  "/reset-password",
]);

export function MainLayout({ children }) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [subscription, setSubscription] = useState(null);

  const isAuthPage = AUTH_FOCUSED_PATHS.has(location.pathname);

  useEffect(() => {
    if (!isAuthenticated || !user?.isEmailVerified) {
      return undefined;
    }

    const controller = new AbortController();
    fetchMySubscription(controller.signal)
      .then((payload) => {
        setSubscription(payload.data?.subscription || null);
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setSubscription(null);
        }
      });

    return () => controller.abort();
  }, [isAuthenticated, user?.isEmailVerified, location.pathname]);

  const effectiveSubscription =
    isAuthenticated && user?.isEmailVerified ? subscription : null;

  if (isAuthPage) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
        <Topbar minimal subscription={effectiveSubscription} />
        <main className="mx-auto flex w-full min-w-0 max-w-7xl flex-1 items-center justify-center px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-slate-200/80 bg-white px-4 py-4 text-center text-xs text-slate-500 dark:border-slate-800/90 dark:bg-[#0f1623] dark:text-slate-400">
          LearnStream &middot; Modern Engineering &amp; Video Learning Platform
        </footer>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        subscription={effectiveSubscription}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <Topbar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          subscription={effectiveSubscription}
        />

        <main className="mx-auto w-full min-w-0 max-w-[1360px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>

        <footer className="border-t border-slate-200/80 bg-white dark:border-slate-800/90 dark:bg-[#0f1623]">
          <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8 dark:text-slate-400">
            <div className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
              <PlayCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>LearnStream</span>
              <span className="font-normal text-slate-400 dark:text-slate-500">
                &middot; Engineering Video Learning
              </span>
            </div>
            <nav className="flex flex-wrap items-center gap-4" aria-label="Footer navigation">
              <Link to="/courses" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Courses
              </Link>
              <Link to="/plans" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Billing &amp; Plans
              </Link>
              <Link to="/meetings" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Meetings
              </Link>
              <Link to="/security" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Security
              </Link>
              <Link to="/help" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Help
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </div>
  );
}
