import { KeyRound } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { FormField } from "@/components/common/FormField";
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
    <section className="mx-auto max-w-md py-4 sm:py-8">
      <div className="mb-6 space-y-2 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400">
          <KeyRound className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Reset your password
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Enter your account email and we will send a single-use reset link valid for 15 minutes.
        </p>
      </div>

      <Card className="p-6 sm:p-7">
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

          <Button type="submit" loading={submitting} className="w-full">
            {submitting ? "Sending reset link..." : "Send Reset Link"}
          </Button>
        </form>
      </Card>

      <p className="mt-5 text-center text-sm text-slate-600 dark:text-slate-400">
        Remember your password?{" "}
        <Link
          to="/login"
          className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Back to sign in
        </Link>
      </p>
    </section>
  );
}
