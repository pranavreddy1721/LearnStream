import { MailCheck } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { FormField } from "@/components/common/FormField";
import { OtpInput } from "@/components/common/OtpInput";
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout";
import { extractApiError } from "@/services/api";
import { isValidEmail } from "@/utils/validators";
import { resendVerificationOtp, verifyEmailOtp } from "./auth.api";
import { useAuth } from "./useAuth";
import { useCooldown } from "./useCooldown";

export function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();

  const initialEmail = location.state?.email || user?.email || "";
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  const { secondsLeft, isCoolingDown, startCooldown, syncCooldownFromMessage } = useCooldown(
    location.state?.justRegistered ? 60 : 0
  );

  async function handleVerify(event) {
    event.preventDefault();
    setError("");
    setSuccessMessage("");

    const nextErrors = {};
    if (!isValidEmail(email)) {
      nextErrors.email = "Please enter a valid email address";
    }
    if (!/^\d{6}$/.test(otp)) {
      nextErrors.otp = "Please enter the complete 6-digit verification code";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setVerifying(true);
    try {
      const payload = await verifyEmailOtp({ email: email.trim(), otp });
      const verifiedUser = payload.data?.user;

      if (user && verifiedUser && user.email === verifiedUser.email) {
        setUser(verifiedUser);
        navigate("/dashboard", {
          replace: true,
          state: { notice: "Email verified successfully. Your account is now active." },
        });
        return;
      }

      setSuccessMessage("Email address verified successfully. You can now sign in.");
      setOtp("");
    } catch (err) {
      const parsed = extractApiError(err, "Verification failed");
      setFieldErrors(parsed.fieldErrors);
      setError(parsed.message);
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    setError("");
    setSuccessMessage("");

    if (!isValidEmail(email)) {
      setFieldErrors({ email: "Enter your account email before requesting a new code" });
      return;
    }

    setResending(true);
    try {
      const payload = await resendVerificationOtp({ email: email.trim() });
      setSuccessMessage(payload.message || "A new verification code has been sent.");
      startCooldown(60);
    } catch (err) {
      const parsed = extractApiError(err, "Unable to resend verification code");
      setError(parsed.message);
      if (parsed.status === 429) {
        syncCooldownFromMessage(parsed.message);
      }
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Email Verification"
      headline="Trusted security built for focused learning."
      description="Confirm your email address with a one-time 6-digit verification code to unlock courses, downloads, and live study rooms."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
            <MailCheck className="h-4.5 w-4.5" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Verify your email
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Enter the 6-digit code sent to your email. Codes expire after 10 minutes.
          </p>
        </div>

        <form onSubmit={handleVerify} noValidate className="space-y-5">
          {error ? <Alert variant="error">{error}</Alert> : null}
          {successMessage ? (
            <Alert variant="success">
              <div className="space-y-2">
                <p>{successMessage}</p>
                {!user ? (
                  <Link
                    to="/login"
                    className="inline-block font-medium text-emerald-800 underline underline-offset-4 dark:text-emerald-100"
                  >
                    Continue to Sign in
                  </Link>
                ) : null}
              </div>
            </Alert>
          ) : null}

          <FormField
            id="verify-email-input"
            label="Email address"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />

          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              6-digit verification code
            </span>
            <OtpInput
              value={otp}
              onChange={setOtp}
              disabled={verifying}
              error={fieldErrors.otp}
            />
          </div>

          <Button type="submit" size="lg" loading={verifying} className="w-full">
            {verifying ? "Verifying..." : "Verify Email"}
          </Button>

          <div className="flex items-center justify-between border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>Didn&apos;t receive the code?</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResend}
              loading={resending}
              disabled={isCoolingDown}
              className="px-2 py-1 text-xs text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
            >
              {isCoolingDown ? `Resend in ${secondsLeft}s` : "Resend code"}
            </Button>
          </div>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
