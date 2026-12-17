export function evaluatePasswordStrength(password = "") {
  const checks = [
    { id: "length", label: "At least 8 characters", met: password.length >= 8 && password.length <= 72 },
    { id: "lower", label: "One lowercase letter", met: /[a-z]/.test(password) },
    { id: "upper", label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { id: "number", label: "One number", met: /\d/.test(password) },
  ];

  const score = checks.filter((rule) => rule.met).length;

  let label = "Weak";
  let barClass = "bg-rose-500";
  if (score === 2) {
    label = "Fair";
    barClass = "bg-amber-500";
  } else if (score === 3) {
    label = "Good";
    barClass = "bg-sky-500";
  } else if (score === 4) {
    label = "Strong";
    barClass = "bg-emerald-500";
  }

  return {
    checks,
    score,
    label,
    barClass,
    isValid: score === checks.length,
  };
}
