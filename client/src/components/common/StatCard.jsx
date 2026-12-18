export function StatCard({ label, value, hint, icon: Icon, tone = "indigo" }) {
  const iconTone =
    tone === "emerald"
      ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400"
      : tone === "amber"
        ? "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400"
        : tone === "sky"
          ? "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400"
          : "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400";

  return (
    <div className="min-w-0 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-[#0f1623] dark:shadow-none dark:hover:border-slate-700 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="truncate text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {value}
          </p>
        </div>
        {Icon ? (
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconTone}`}>
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
      </div>
      {hint ? (
        <p className="mt-2.5 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}
