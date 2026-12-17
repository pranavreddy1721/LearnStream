import { Laptop, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { OtpInput } from "@/components/common/OtpInput";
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
      <section className="mx-auto max-w-md space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:shadow-none">
        <Alert variant="warning" title="Verification challenge missing">
          Please sign in again to start a new device verification challenge.
        </Alert>
        <Link
          to="/login"
          className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500"
        >
          Back to Sign In
        </Link>
      </section>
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
    <section className="mx-auto max-w-md py-4 sm:py-8">
      <div className="mb-6 space-y-2 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          New device verification
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          We sent a 6-digit login code to{" "}
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {email || "your email"}
          </span>
          .
        </p>
      </div>

      <Card className="p-6 sm:p-7">
        <form onSubmit={handleVerify} noValidate className="space-y-5">
        {device ? (
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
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

        <Button type="submit" loading={verifying} className="w-full">
          {verifying ? "Verifying device..." : "Verify & Sign In"}
        </Button>

        <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <Link
            to="/login"
            className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Use another account
          </Link>
          <Button
            type="button"
            variant="ghost"
            onClick={handleResend}
            loading={resending}
            disabled={isCoolingDown}
            className="px-2 py-1 text-xs text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            {isCoolingDown ? `Resend in ${secondsLeft}s` : "Resend code"}
          </Button>
        </div>
        </form>
      </Card>
    </section>
  );
}
