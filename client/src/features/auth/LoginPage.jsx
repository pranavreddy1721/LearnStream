import { LogIn, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { FormField } from "@/components/common/FormField";
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout";
import { extractApiError } from "@/services/api";
import { isValidEmail } from "@/utils/validators";
import { loginAccount } from "./auth.api";
import { useAuth } from "./useAuth";

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { establishSession } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [trustDevice, setTrustDevice] = useState(true);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNeedsEmailVerification(false);

    const nextErrors = {};
    if (!isValidEmail(email)) {
      nextErrors.email = "Please enter a valid email address";
    }
    if (!password) {
      nextErrors.password = "Password is required";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = await loginAccount({
        email: email.trim(),
        password,
      });

      const data = payload.data;
      if (data.requiresOtp) {
        navigate("/verify-login-otp", {
          replace: true,
          state: {
            challengeToken: data.challengeToken,
            email: email.trim(),
            otpExpiresAt: data.otpExpiresAt,
            device: data.device,
            trustDevice,
          },
        });
        return;
      }

      establishSession(data.user, data.accessToken);
      const destination = location.state?.from || "/dashboard";
      navigate(destination, { replace: true });
    } catch (err) {
      const parsed = extractApiError(err, "Unable to sign in");
      setFieldErrors(parsed.fieldErrors);
      setError(parsed.message);
      if (parsed.status === 403) {
        setNeedsEmailVerification(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Welcome to LearnStream"
      headline="Your learning journey starts here."
      description="Sign in to resume synced HD lessons, manage controlled downloads, and collaborate in live WebRTC study rooms."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="ls-stagger-1 flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
            <LogIn className="h-4.5 w-4.5" />
          </div>
          <h2 className="ls-stagger-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Welcome back
          </h2>
          <p className="ls-stagger-2 text-sm text-slate-600 dark:text-slate-400">
            Sign in to your LearnStream account. Protected with device verification.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="ls-stagger-3 space-y-5">
          {error ? (
            <Alert variant={needsEmailVerification ? "warning" : "error"}>
              <div className="space-y-2">
                <p>{error}</p>
                {needsEmailVerification ? (
                  <Link
                    to="/verify-email"
                    state={{ email: email.trim() }}
                    className="inline-block font-medium text-amber-800 underline underline-offset-4 dark:text-amber-100"
                  >
                    Verify your email now
                  </Link>
                ) : null}
              </div>
            </Alert>
          ) : null}

          <FormField
            id="login-email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />

          <div className="space-y-2">
            <FormField
              id="login-password"
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              required
            />
            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-indigo-600 transition hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={trustDevice}
              onChange={(e) => setTrustDevice(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-indigo-500"
            />
            <span>
              Remember this as a trusted device{" "}
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Skip login OTP on future sign-ins from this browser.
              </span>
            </span>
          </label>

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            className="w-full transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:shadow-indigo-600/25 dark:hover:shadow-indigo-500/25"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </Button>

          <div className="flex items-center justify-center gap-1.5 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>New devices prompt for a one-time email verification code</span>
          </div>
        </form>

        <p className="ls-stagger-3 text-center text-sm text-slate-600 dark:text-slate-400">
          New to LearnStream?{" "}
          <Link
            to="/register"
            className="font-semibold text-indigo-600 transition hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Create an account
          </Link>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
