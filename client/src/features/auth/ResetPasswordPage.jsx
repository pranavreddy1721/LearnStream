import { Check, LockKeyhole, X } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { FormField } from "@/components/common/FormField";
import { extractApiError } from "@/services/api";
import { resetPasswordRequest } from "./auth.api";
import { evaluatePasswordStrength } from "./passwordStrength";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get("token") || "";

  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const strength = evaluatePasswordStrength(password);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const nextErrors = {};
    if (!token.trim()) {
      nextErrors.token = "A valid reset token from your email link is required";
    }
    if (!strength.isValid) {
      nextErrors.password = "Password must meet all security requirements below";
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      await resetPasswordRequest({
        token: token.trim(),
        password,
      });
      setCompleted(true);
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      const parsed = extractApiError(err, "Unable to reset password");
      setFieldErrors(parsed.fieldErrors || {});
      setError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto max-w-md py-4 sm:py-8">
      <div className="mb-6 space-y-2 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400">
          <LockKeyhole className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Choose a new password
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Updating your password signs out all active devices cleanly.
        </p>
      </div>

      <Card className="p-6 sm:p-7">
        {completed ? (
          <div className="space-y-4">
            <Alert variant="success">
              Your password has been updated and previous sessions were revoked. You can now sign in with your new password.
            </Alert>
            <Link to="/login" className="block">
              <Button className="w-full">Continue to Sign In</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {error ? <Alert variant="error">{error}</Alert> : null}

            {!initialToken ? (
              <FormField
                id="reset-token"
                label="Reset token"
                type="text"
                placeholder="Paste reset token from email"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                error={fieldErrors.token}
                required
              />
            ) : null}

            <div className="space-y-3">
              <FormField
                id="reset-password"
                label="New password"
                type="password"
                autoComplete="new-password"
                placeholder="Create a strong password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
                required
              />

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Password strength</span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {strength.label}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= step ? strength.barClass : "bg-slate-200 dark:bg-slate-800"
                      }`}
                    />
                  ))}
                </div>
                <ul className="grid gap-1 pt-1 text-xs sm:grid-cols-2">
                  {strength.checks.map((rule) => (
                    <li
                      key={rule.id}
                      className={`flex items-center gap-1.5 ${
                        rule.met
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {rule.met ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                      <span>{rule.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <FormField
              id="reset-confirm-password"
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={fieldErrors.confirmPassword}
              required
            />

            <Button type="submit" loading={submitting} className="w-full">
              {submitting ? "Updating password..." : "Update Password"}
            </Button>
          </form>
        )}
      </Card>

      <p className="mt-5 text-center text-sm text-slate-600 dark:text-slate-400">
        Need another link?{" "}
        <Link
          to="/forgot-password"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Request password reset
        </Link>
      </p>
    </section>
  );
}
