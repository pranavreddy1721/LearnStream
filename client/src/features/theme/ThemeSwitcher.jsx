import { Clock, Moon, Sun } from "lucide-react";
import { useTheme } from "./useTheme";

const THEME_OPTIONS = [
  { value: "auto", label: "Auto", title: "Automatic (IST: Light 5 AM–11:59 AM, Dark 12 PM–4:59 AM)", Icon: Clock },
  { value: "light", label: "Light", title: "Always use Light theme", Icon: Sun },
  { value: "dark", label: "Dark", title: "Always use Dark theme", Icon: Moon },
];

export function ThemeSwitcher({ compact = false }) {
  const { preference, resolvedTheme, savingTheme, setThemePreference } = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="inline-flex shrink-0 items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800/90"
    >
      {THEME_OPTIONS.map((option) => {
        const Icon = option.Icon;
        const isSelected = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={savingTheme}
            onClick={() => setThemePreference(option.value)}
            title={option.title}
            aria-pressed={isSelected}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition disabled:opacity-60 ${
              isSelected
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {!compact ? <span>{option.label}</span> : null}
          </button>
        );
      })}
      {!compact ? (
        <span className="sr-only">Active theme: {resolvedTheme}</span>
      ) : null}
    </div>
  );
}
