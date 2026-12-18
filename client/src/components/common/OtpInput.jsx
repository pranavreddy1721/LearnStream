import { useRef } from "react";

const OTP_LENGTH = 6;

export function OtpInput({ value = "", onChange, disabled = false, error }) {
  const inputRefs = useRef([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, idx) => value[idx] || "");

  function updateDigit(index, char) {
    const cleaned = char.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      onChange(next.join(""));
      return;
    }

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, OTP_LENGTH);
      onChange(pasted);
      const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    onChange(next.join(""));

    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index, event) {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event) {
    event.preventDefault();
    const pastedDigits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pastedDigits) return;

    onChange(pastedDigits);
    const focusIdx = Math.min(pastedDigits.length, OTP_LENGTH - 1);
    inputRefs.current[focusIdx]?.focus();
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 sm:gap-3" onPaste={handlePaste}>
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={1}
            disabled={disabled}
            aria-label={`Verification code digit ${index + 1}`}
            value={digit}
            onChange={(e) => updateDigit(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            className={`h-12 w-full max-w-12 rounded-xl border bg-white text-center text-lg font-semibold tabular-nums text-slate-900 shadow-2xs transition duration-150 focus:-translate-y-0.5 focus:outline-none focus:ring-2 disabled:opacity-60 dark:bg-slate-950/75 dark:text-white dark:shadow-none ${
              error
                ? "border-rose-500/70 focus:border-rose-500 focus:ring-rose-500/20"
                : "border-slate-300/90 hover:border-slate-400 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700/90 dark:hover:border-slate-600 dark:focus:border-indigo-400"
            }`}
          />
        ))}
      </div>
      {error ? <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p> : null}
    </div>
  );
}
