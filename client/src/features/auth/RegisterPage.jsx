import { Check, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { FormField } from "@/components/common/FormField";
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout";
import { extractApiError } from "@/services/api";
import { isValidEmail } from "@/utils/validators";
import { registerAccount } from "./auth.api";
import { evaluatePasswordStrength } from "./passwordStrength";
import { useAuth } from "./useAuth";

export function RegisterPage() {
  const navigate = useNavigate();
  const { establishSession } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const strength = evaluatePasswordStrength(password);

  function validateForm() {
    const nextErrors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      nextErrors.name = "Name must be between 2 and 80 characters";
    }
    if (!isValidEmail(trimmedEmail)) {
      nextErrors.email = "Please enter a valid email address";
    }
    if (!strength.isValid) {
      nextErrors.password = "Password does not meet all security requirements";
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!validateForm()) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = await registerAccount({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      const { user, accessToken, verificationExpiresAt } = payload.data;
      establishSession(user, accessToken);

      navigate("/verify-email", {
        replace: true,
        state: {
          email: user.email,
          verificationExpiresAt,
          justRegistered: true,
        },
      });
    } catch (error) {
      const parsed = extractApiError(error, "Unable to create your account");
      setFieldErrors(parsed.fieldErrors);
      setFormError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Create Account"
      headline="Master modern engineering step by step."
      description="Create your verified LearnStream profile to unlock structured video tracks, offline quotas, and collaborative live sessions."
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
            <ShieldCheck className="h-4.5 w-4.5" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Create your account
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Join LearnStream with verified email protection.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError ? <Alert variant="error">{formError}</Alert> : null}

          <FormField
            id="register-name"
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="Pranav Sharma"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fieldErrors.name}
            required
          />

          <FormField
            id="register-email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />

          <div className="space-y-3">
            <FormField
              id="register-password"
              label="Password"
              type="password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              required
            />

            <div className="space-y-2 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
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

          <Button type="submit" size="lg" loading={submitting} className="w-full">
            {submitting ? "Creating account..." : "Create Account"}
          </Button>
        </form>

        <p className="text-center text-sm text-slate-600 dark:text-slate-400">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-indigo-600 transition hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Sign in
          </Link>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
