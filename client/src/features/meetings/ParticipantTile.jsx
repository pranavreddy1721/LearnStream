import { Crown, Hand, Mic, MicOff, MonitorUp, Pin, PinOff, Shield, VideoOff } from "lucide-react";
import { useEffect, useRef } from "react";

function getInitials(name) {
  return String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export function ParticipantTile({
  participant,
  stream,
  isLocal = false,
  isPinned = false,
  onTogglePin,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) {
      return;
    }

    if (videoEl.srcObject !== (stream || null)) {
      videoEl.srcObject = stream || null;
    }
  }, [stream]);

  const showVideo =
    Boolean(stream?.getVideoTracks()?.length) &&
    (!participant.isVideoOff || participant.isScreenSharing);

  return (
    <div
      className={`relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border bg-slate-900 ${
        participant.isHandRaised
          ? "border-amber-400/80 ring-1 ring-amber-400/40"
          : participant.isScreenSharing
            ? "border-emerald-500/70"
            : "border-slate-300 dark:border-slate-800"
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`h-full w-full ${
          participant.isScreenSharing ? "object-contain bg-black" : "object-cover"
        } ${showVideo ? "block" : "hidden"}`}
      />

      {!showVideo ? (
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-indigo-500/40 bg-indigo-500/20 text-lg font-bold text-indigo-200">
            {getInitials(participant.name)}
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
            <VideoOff className="h-3.5 w-3.5" />
            Camera off
          </span>
        </div>
      ) : null}

      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
        {participant.role === "host" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600/90 px-2 py-0.5 text-xs font-medium text-white">
            <Crown className="h-3 w-3" />
            Host
          </span>
        ) : null}
        {participant.role === "cohost" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-600/90 px-2 py-0.5 text-xs font-medium text-white">
            <Shield className="h-3 w-3" />
            Co-Host
          </span>
        ) : null}
        {participant.isScreenSharing ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-xs font-medium text-white">
            <MonitorUp className="h-3 w-3" />
            Sharing screen
          </span>
        ) : null}
        {participant.isHandRaised ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-slate-950">
            <Hand className="h-3 w-3" />
            Hand raised
          </span>
        ) : null}
      </div>

      {onTogglePin ? (
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={isPinned ? `Unpin ${participant.name}` : `Pin ${participant.name}`}
          className="absolute right-3 top-3 rounded-lg bg-slate-950/70 p-1.5 text-slate-200 transition hover:bg-slate-800"
        >
          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        </button>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent px-3 py-2">
        <span className="truncate text-xs font-medium text-white sm:text-sm">
          {participant.name}
          {isLocal ? " (You)" : ""}
        </span>
        <span
          className={`inline-flex items-center rounded-full p-1 ${
            participant.isAudioMuted
              ? "bg-rose-500/20 text-rose-300"
              : "bg-emerald-500/20 text-emerald-300"
          }`}
          title={participant.isAudioMuted ? "Muted" : "Unmuted"}
        >
          {participant.isAudioMuted ? (
            <MicOff className="h-3.5 w-3.5" />
          ) : (
            <Mic className="h-3.5 w-3.5" />
          )}
        </span>
      </div>
    </div>
  );
}
