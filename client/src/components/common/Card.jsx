export function Card({ className = "", children, ...props }) {
  return (
    <div
      className={`min-w-0 max-w-full rounded-xl border border-slate-200/90 bg-white shadow-xs transition-colors dark:border-slate-800 dark:bg-[#0f1623] dark:shadow-none ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, description, icon: Icon, actions, className = "" }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800/90 sm:px-6 ${className}`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon ? (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
        <div className="min-w-0">
          {title ? (
            <h2 className="truncate text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h2>
          ) : null}
          {description ? (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className = "", children }) {
  return <div className={`p-5 sm:p-6 ${className}`}>{children}</div>;
}
