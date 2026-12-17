import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export function PageHeader({
  eyebrow,
  title,
  description,
  icon: Icon,
  backTo,
  backLabel,
  actions,
}) {
  return (
    <div className="space-y-3 border-b border-slate-200/80 pb-5 dark:border-slate-800/80">
      {backTo ? (
        <Link
          to={backTo}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel || "Back"}
        </Link>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          {eyebrow ? (
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {eyebrow}
            </p>
          ) : null}
          <div className="flex items-center gap-2.5">
            {Icon ? (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                <Icon className="h-5 w-5" />
              </div>
            ) : null}
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-[26px]">
              {title}
            </h1>
          </div>
          {description ? (
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">{description}</p>
          ) : null}
        </div>

        {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
      </div>
    </div>
  );
}
