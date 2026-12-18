import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export function FormField({
  id,
  label,
  type = "text",
  error,
  hint,
  className = "",
  ...inputProps
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const resolvedType = isPassword && showPassword ? "text" : type;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={resolvedType}
          aria-invalid={Boolean(error)}
          className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition duration-150 focus:outline-none focus:ring-2 dark:bg-slate-950/70 dark:text-white dark:placeholder-slate-500 ${
            error
              ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20"
              : "border-slate-300/90 hover:border-slate-400/80 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700/90 dark:hover:border-slate-600 dark:focus:border-indigo-400"
          } ${isPassword ? "pr-10" : ""}`}
          {...inputProps}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 transition hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}
