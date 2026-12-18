import {
  BookOpen,
  Play,
  PlayCircle,
  ShieldCheck,
  Video,
} from "lucide-react";
import { Link } from "react-router-dom";

export function AuthSplitLayout({
  headline = "Your learning journey starts here.",
  description = "Master full-stack engineering with adaptive video courses, synced resume progress, and live collaborative study rooms.",
  badgeLabel = "Engineering Video Platform",
  children,
}) {
  return (
    <div className="mx-auto grid w-full max-w-6xl items-stretch overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0f1623] dark:shadow-none lg:grid-cols-12">
      <div className="ls-auth-bg relative hidden flex-col justify-between overflow-hidden p-8 text-white lg:col-span-6 lg:flex xl:p-10">
        <div
          aria-hidden="true"
          className="ls-auth-grid pointer-events-none absolute inset-0 opacity-50"
        />
        <div
          aria-hidden="true"
          className="ls-glow-pulse pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-indigo-600/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="ls-glow-pulse-alt pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-sky-500/20 blur-3xl"
        />

        <div className="relative z-10 space-y-6">
          <Link to="/" className="ls-stagger-1 inline-flex items-center gap-2.5 text-base font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <PlayCircle className="h-5 w-5" />
            </span>
            <span>LearnStream</span>
          </Link>

          <div className="space-y-3 pt-2">
            <span className="ls-stagger-1 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-[11px] font-medium text-indigo-200">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
              {badgeLabel}
            </span>
            <h1 className="ls-stagger-2 text-3xl font-semibold leading-tight tracking-tight text-white xl:text-[34px]">
              {headline}
            </h1>
            <p className="ls-stagger-3 max-w-md text-sm leading-relaxed text-slate-300">
              {description}
            </p>
          </div>
        </div>

        <div className="relative z-10 my-8 space-y-3.5">
          <div className="ls-float-slow rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600/80 text-white">
                  <Play className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-white">Adaptive HD Player &amp; Sync</p>
                  <p className="text-[11px] text-slate-400">
                    Subtitles, playback speeds &amp; progress resume
                  </p>
                </div>
              </div>
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                Active
              </span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-2/3 rounded-full bg-indigo-400" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="ls-float-alt rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300">
                <Video className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-white">WebRTC Study Rooms</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Live screen sharing &amp; peer chat
              </p>
            </div>

            <div className="ls-float-gentle rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-white">OTP &amp; Device Guard</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Trusted devices &amp; session control
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-indigo-400" />
            Structured Engineering Tracks
          </span>
          <span>Auto IST Theme &middot; Protected Streams</span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-center px-5 py-8 sm:px-10 lg:col-span-6 lg:py-10">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
