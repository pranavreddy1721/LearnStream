import { Laptop, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { OtpInput } from "@/components/common/OtpInput";
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout";
import { extractApiError } from "@/services/api";
import { resendDeviceLoginOtp, verifyDeviceLoginOtp } from "./auth.api";
import { useAuth } from "./useAuth";
import { useCooldown } from "./useCooldown";

export function VerifyLoginOtpPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { establishSession } = useAuth();

  const challengeState = location.state || {};
  const { challengeToken, email, device } = challengeState;

  const [otp, setOtp] = useState("");
  const [trustDevice, setTrustDevice] = useState(challengeState.trustDevice ?? true);
  const [otpError, setOtpError] = useState("");
  const [formError, setFormError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  const { secondsLeft, isCoolingDown, startCooldown, syncCooldownFromMessage } = useCooldown(60);

  if (!challengeToken) {
    return (
      <AuthSplitLayout
        badgeLabel="Device Security"
        headline="Trusted device check required."
        description="Sign in from your credentials screen to initiate a fresh new-device verification code."
      >
        <div className="space-y-5">
          <Alert variant="warning" title="Verification challenge missing">
            Please sign in again to start a new device verification challenge.
          </Alert>
          <Link to="/login" className="block">
            <Button size="lg" className="w-full">
              Back to Sign In
            </Button>
          </Link>
        </div>
      </AuthSplitLayout>
    );
  }

  async function handleVerify(event) {
    event.preventDefault();
    setFormError("");
    setStatusMessage("");
    setOtpError("");

    if (!/^\d{6}$/.test(otp)) {
      setOtpError("Please enter the 6-digit login verification code");
      return;
    }

    setVerifying(true);
    try {
      const payload = await verifyDeviceLoginOtp({
        challengeToken,
        otp,
        trustDevice,
      });

      const { user, accessToken } = payload.data;
      establishSession(user, accessToken);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      const parsed = extractApiError(err, "Device verification failed");
      setOtpError(parsed.fieldErrors.otp || "");
      setFormError(parsed.message);
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    setFormError("");
    setStatusMessage("");
    setResending(true);

    try {
      const payload = await resendDeviceLoginOtp({ challengeToken });
      setStatusMessage(payload.message || "A new login verification code has been sent.");
      startCooldown(60);
    } catch (err) {
      const parsed = extractApiError(err, "Unable to resend verification code");
      setFormError(parsed.message);
      if (parsed.status === 429) {
        syncCooldownFromMessage(parsed.message);
      }
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Device Verification"
      headline="Protecting every new browser sign-in."
      description="We detected a sign-in from a new or unrecognized device. Confirm the 6-digit email code before entering your workspace."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-400">
            <ShieldAlert className="h-4.5 w-4.5" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            New device verification
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            We sent a 6-digit login code to{" "}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {email || "your email"}
            </span>
            .
          </p>
        </div>

        <form onSubmit={handleVerify} noValidate className="space-y-5">
          {device ? (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div className="space-y-0.5">
                <p className="font-medium text-slate-900 dark:text-white">{device.deviceName}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  {device.browser} &middot; {device.os} &middot; Approx. location:{" "}
                  {device.approximateLocation}
                </p>
              </div>
            </div>
          ) : null}

          {formError ? <Alert variant="error">{formError}</Alert> : null}
          {statusMessage ? <Alert variant="success">{statusMessage}</Alert> : null}

          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              6-digit login verification code
            </span>
            <OtpInput value={otp} onChange={setOtp} disabled={verifying} error={otpError} />
            <p className="text-xs text-slate-500 dark:text-slate-400">Expires in 10 minutes.</p>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={trustDevice}
              onChange={(e) => setTrustDevice(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-indigo-500"
            />
            <span>Trust this device for future logins</span>
          </label>

          <Button type="submit" size="lg" loading={verifying} className="w-full">
            {verifying ? "Verifying device..." : "Verify & Sign In"}
          </Button>

          <div className="flex items-center justify-between border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Link
              to="/login"
              className="font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Use another account
            </Link>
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
