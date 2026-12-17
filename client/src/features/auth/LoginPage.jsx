import { LogIn, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { FormField } from "@/components/common/FormField";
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
    <section className="mx-auto max-w-md py-4 sm:py-8">
      <div className="mb-6 space-y-2 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400">
          <LogIn className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Sign in to LearnStream
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Protected with device verification and login activity monitoring.
        </p>
      </div>

      <Card className="p-6 sm:p-7">
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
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
              className="text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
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

        <Button type="submit" loading={submitting} className="w-full">
          {submitting ? "Signing in..." : "Sign In"}
        </Button>

        <div className="flex items-center justify-center gap-1.5 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>New devices prompt for a one-time email verification code</span>
        </div>
        </form>
      </Card>

      <p className="mt-5 text-center text-sm text-slate-600 dark:text-slate-400">
        New to LearnStream?{" "}
        <Link
          to="/register"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Create an account
        </Link>
      </p>
    </section>
  );
}
