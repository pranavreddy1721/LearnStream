import { KeyRound } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { FormField } from "@/components/common/FormField";
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout";
import { extractApiError } from "@/services/api";
import { isValidEmail } from "@/utils/validators";
import { forgotPasswordRequest } from "./auth.api";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccessMessage("");
    setFieldError("");

    if (!isValidEmail(email)) {
      setFieldError("Please enter a valid email address");
      return;
    }

    setSubmitting(true);
    try {
      const response = await forgotPasswordRequest({ email: email.trim() });
      setSuccessMessage(
        response?.message ||
          "If an account exists for this email, a password reset link has been sent."
      );
    } catch (err) {
      const parsed = extractApiError(err, "Unable to process password reset request");
      setFieldError(parsed.fieldErrors?.email || "");
      setError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Account Recovery"
      headline="Regain secure access in moments."
      description="Request a single-use password reset link. Updating your password automatically invalidates older sessions across devices."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
            <KeyRound className="h-4.5 w-4.5" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Reset your password
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Enter your account email and we will send a single-use reset link valid for 15 minutes.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {error ? <Alert variant="error">{error}</Alert> : null}
          {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

          <FormField
            id="forgot-email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldError}
            required
          />

          <Button type="submit" size="lg" loading={submitting} className="w-full">
            {submitting ? "Sending reset link..." : "Send Reset Link"}
          </Button>
        </form>

        <p className="text-center text-sm text-slate-600 dark:text-slate-400">
          Remember your password?{" "}
          <Link
            to="/login"
            className="font-semibold text-indigo-600 transition hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Back to sign in
          </Link>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
