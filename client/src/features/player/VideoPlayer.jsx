import {
  Keyboard,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RotateCcw,
  Subtitles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Spinner } from "@/components/common/Spinner";
import { formatDuration } from "@/utils/formatters";

const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PROGRESS_SAVE_MIN_INTERVAL_MS = 5000;
const PROGRESS_SAVE_MIN_DELTA_SEC = 5;
const MAX_STREAM_TOKEN_RENEWALS = 2;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function VideoPlayer({
  src,
  sources = [],
  title,
  subtitles = [],
  previewThumbnails = [],
  initialPositionSeconds = 0,
  autoPlayOnLoad = false,
  playbackRate: controlledPlaybackRate = 1,
  onPlaybackRateChange,
  theaterMode = false,
  onToggleTheaterMode,
  onSaveProgress,
  onRenewStreamToken = null,
  onEnded,
  autoplayNext = null,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const lastSavedPosRef = useRef(initialPositionSeconds);
  const lastSavedAtRef = useRef(0);
  const seekDebounceRef = useRef(null);
  const idleTimerRef = useRef(null);
  const errorProbeAbortRef = useRef(null);
  const tokenRenewalAttemptsRef = useRef(0);
  const resumeSwitchRef = useRef(null);
  const restoredPositionRef = useRef(false);

  const [pipSupported] = useState(
    () => typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled)
  );
  const [activeQuality, setActiveQuality] = useState(
    () => (sources.find((item) => item.allowed !== false) || sources[0])?.quality || ""
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(Boolean(src));
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [localPlaybackRate, setLocalPlaybackRate] = useState(controlledPlaybackRate);
  const [activeSubtitle, setActiveSubtitle] = useState(subtitles[0]?.lang || "off");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isHoveringControls, setIsHoveringControls] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [hoverInfo, setHoverInfo] = useState(null);
  const [resumeBanner, setResumeBanner] = useState("");
  const [mediaError, setMediaError] = useState("");

  const playbackRate = onPlaybackRateChange ? controlledPlaybackRate : localPlaybackRate;

  const selectedSourceObj =
    sources.length > 1
      ? sources.find((item) => item.quality === activeQuality && item.allowed !== false) ||
        sources.find((item) => item.allowed !== false) ||
        sources[0]
      : sources.length === 1 && sources[0].allowed !== false
        ? sources[0]
        : null;
  const activeSrc = selectedSourceObj?.src || src || "";
  const effectiveError = !activeSrc
    ? "This lesson video is currently unavailable."
    : mediaError;

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleIdleHide = useCallback(
    (delayMs = 2500) => {
      clearIdleTimer();
      const video = videoRef.current;
      if (!video || video.paused || video.ended || isHoveringControls || showShortcuts) {
        return;
      }
      idleTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, delayMs);
    },
    [clearIdleTimer, isHoveringControls, showShortcuts]
  );

  const wakeControls = useCallback(
    (delayMs = 2500) => {
      setControlsVisible(true);
      scheduleIdleHide(delayMs);
    },
    [scheduleIdleHide]
  );

  useEffect(() => {
    const videoEl = videoRef.current;
    function handleFullscreenChange() {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    }
    function handleEnterPip() {
      setIsPipActive(true);
    }
    function handleLeavePip() {
      setIsPipActive(false);
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    videoEl?.addEventListener("enterpictureinpicture", handleEnterPip);
    videoEl?.addEventListener("leavepictureinpicture", handleLeavePip);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      videoEl?.removeEventListener("enterpictureinpicture", handleEnterPip);
      videoEl?.removeEventListener("leavepictureinpicture", handleLeavePip);
      clearIdleTimer();
      if (seekDebounceRef.current) {
        window.clearTimeout(seekDebounceRef.current);
      }
      errorProbeAbortRef.current?.abort();
    };
  }, [clearIdleTimer]);

  const flushProgress = useCallback(
    (pos, totalDuration) => {
      if (!onSaveProgress) return;
      lastSavedPosRef.current = pos;
      lastSavedAtRef.current = Date.now();
      onSaveProgress(pos, totalDuration);
    },
    [onSaveProgress]
  );

  function syncTextTracks(videoEl, selectedLang) {
    if (!videoEl?.textTracks) return;
    for (let i = 0; i < videoEl.textTracks.length; i += 1) {
      const track = videoEl.textTracks[i];
      track.mode = track.language === selectedLang ? "showing" : "disabled";
    }
  }

  function updateBufferedProgress(video) {
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
      return;
    }
    const ranges = video.buffered;
    if (!ranges || ranges.length === 0) {
      setBufferedPercent(0);
      return;
    }
    const end = ranges.end(ranges.length - 1);
    setBufferedPercent(clamp((end / video.duration) * 100, 0, 100));
  }

  function handleLoadedMetadata() {
    const video = videoRef.current;
    if (!video) return;

    tokenRenewalAttemptsRef.current = 0;
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    setDuration(total);
    setIsBuffering(false);
    video.playbackRate = playbackRate;
    video.volume = volume;
    video.muted = isMuted;
    syncTextTracks(video, activeSubtitle);
    updateBufferedProgress(video);

    if (resumeSwitchRef.current) {
      const { time, shouldPlay } = resumeSwitchRef.current;
      resumeSwitchRef.current = null;
      const clamped = clamp(time, 0, Math.max(0, total - 0.5));
      video.currentTime = clamped;
      setCurrentTime(clamped);
      if (shouldPlay) {
        video.play().catch(() => {});
      }
      return;
    }

    if (
      !restoredPositionRef.current &&
      initialPositionSeconds > 0 &&
      total > 2 &&
      initialPositionSeconds < total - 1
    ) {
      const safeTarget = clamp(initialPositionSeconds, 0, Math.max(0, total - 0.5));
      video.currentTime = safeTarget;
      setCurrentTime(safeTarget);
      lastSavedPosRef.current = safeTarget;
      setResumeBanner(`Resumed from ${formatDuration(safeTarget)}`);
      window.setTimeout(() => setResumeBanner(""), 4000);
    }
    restoredPositionRef.current = true;

    if (autoPlayOnLoad) {
      video.play().catch(() => {});
    }
  }

  function togglePlayPause() {
    const video = videoRef.current;
    if (!video || effectiveError) return;

    wakeControls();
    if (video.paused || video.ended) {
      video.play().catch(() => {
        setMediaError("Browser blocked playback. Click Play again to start.");
      });
    } else {
      video.pause();
    }
  }

  function handleTimeUpdate() {
    const video = videoRef.current;
    if (!video) return;

    const nowTime = video.currentTime;
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    setCurrentTime(nowTime);
    updateBufferedProgress(video);

    const nowMs = Date.now();
    const enoughDelta = Math.abs(nowTime - lastSavedPosRef.current) >= PROGRESS_SAVE_MIN_DELTA_SEC;
    const enoughTimeElapsed = nowMs - lastSavedAtRef.current >= PROGRESS_SAVE_MIN_INTERVAL_MS;
    if (enoughDelta && enoughTimeElapsed) {
      flushProgress(nowTime, total);
    }
  }

  function handlePause() {
    setIsPlaying(false);
    setControlsVisible(true);
    clearIdleTimer();

    const video = videoRef.current;
    if (!video || video.ended) return;

    const total = Number.isFinite(video.duration) ? video.duration : 0;
    if (Math.abs(video.currentTime - lastSavedPosRef.current) >= 1) {
      flushProgress(video.currentTime, total);
    }
  }

  function handleVideoEnded() {
    setIsPlaying(false);
    setIsBuffering(false);
    setControlsVisible(true);
    clearIdleTimer();

    const video = videoRef.current;
    const total = video && Number.isFinite(video.duration) ? video.duration : duration;
    flushProgress(total, total);
    onEnded?.(total);
  }

  function scheduleDebouncedSeekSave(targetTime) {
    if (seekDebounceRef.current) {
      window.clearTimeout(seekDebounceRef.current);
    }
    seekDebounceRef.current = window.setTimeout(() => {
      flushProgress(targetTime, duration);
    }, 400);
  }

  function handleSeek(event) {
    const nextTime = Number(event.target.value);
    const video = videoRef.current;
    if (!video) return;

    wakeControls();
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    setResumeBanner("");
    scheduleDebouncedSeekSave(nextTime);
  }

  function stepSeek(deltaSeconds) {
    const video = videoRef.current;
    if (!video || effectiveError) return;

    wakeControls();
    const nextTime = clamp(video.currentTime + deltaSeconds, 0, duration || 0);
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    scheduleDebouncedSeekSave(nextTime);
  }

  function setPlayerVolume(nextVolume) {
    const clamped = clamp(nextVolume, 0, 1);
    const video = videoRef.current;
    setVolume(clamped);
    setIsMuted(clamped === 0);
    if (video) {
      video.volume = clamped;
      video.muted = clamped === 0;
    }
  }

  function handleVolumeChange(event) {
    wakeControls();
    setPlayerVolume(Number(event.target.value));
  }

  function toggleMute() {
    const video = videoRef.current;
    const nextMuted = !isMuted;
    wakeControls();
    setIsMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
      if (!nextMuted && volume === 0) {
        setVolume(0.5);
        video.volume = 0.5;
      }
    }
  }

  function handleSpeedChange(event) {
    const nextRate = Number(event.target.value);
    wakeControls();
    if (onPlaybackRateChange) {
      onPlaybackRateChange(nextRate);
    } else {
      setLocalPlaybackRate(nextRate);
    }
    if (videoRef.current) {
      videoRef.current.playbackRate = nextRate;
    }
  }

  function handleSubtitleChange(event) {
    const nextLang = event.target.value;
    wakeControls();
    setActiveSubtitle(nextLang);
    syncTextTracks(videoRef.current, nextLang);
  }

  function cycleSubtitles() {
    if (subtitles.length === 0) return;
    const options = ["off", ...subtitles.map((t) => t.lang)];
    const currentIndex = options.indexOf(activeSubtitle);
    const nextLang = options[(currentIndex + 1) % options.length];
    wakeControls();
    setActiveSubtitle(nextLang);
    syncTextTracks(videoRef.current, nextLang);
  }

  function handleQualityChange(event) {
    const nextQuality = event.target.value;
    if (nextQuality === activeQuality || !videoRef.current) return;
    wakeControls();
    resumeSwitchRef.current = {
      time: videoRef.current.currentTime,
      shouldPlay: !videoRef.current.paused && !videoRef.current.ended,
    };
    setIsBuffering(true);
    setActiveQuality(nextQuality);
  }

  function toggleFullscreen() {
    const container = containerRef.current;
    if (!container) return;

    wakeControls();
    if (document.fullscreenElement === container) {
      document.exitFullscreen?.();
    } else {
      container.requestFullscreen?.();
    }
  }

  async function togglePictureInPicture() {
    const video = videoRef.current;
    if (!video || !pipSupported || video.disablePictureInPicture) return;

    wakeControls();
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejection when video metadata is not yet ready or blocked
    }
  }

  async function handleMediaError() {
    setIsBuffering(false);
    setIsPlaying(false);
    setControlsVisible(true);

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setMediaError("You appear to be offline. Reconnect to the internet and click Retry Video.");
      return;
    }

    errorProbeAbortRef.current?.abort();
    const controller = new AbortController();
    errorProbeAbortRef.current = controller;

    try {
      const response = await fetch(activeSrc, {
        method: "GET",
        headers: { Range: "bytes=0-0" },
        credentials: "include",
        signal: controller.signal,
      });

      if (response.status === 404) {
        setMediaError("This lesson video is currently unavailable on the server.");
        return;
      }
      if (response.status === 403) {
        setMediaError(
          "Access denied. An active subscription or verified email is required to stream this video."
        );
        return;
      }
      if (response.status === 401) {
        if (onRenewStreamToken && tokenRenewalAttemptsRef.current < MAX_STREAM_TOKEN_RENEWALS) {
          tokenRenewalAttemptsRef.current += 1;
          const videoEl = videoRef.current;
          const resumeAt =
            videoEl && Number.isFinite(videoEl.currentTime) && videoEl.currentTime > 0
              ? videoEl.currentTime
              : currentTime;
          const shouldPlay = Boolean(videoEl && !videoEl.paused && !videoEl.ended);

          setMediaError("");
          setIsBuffering(true);
          if (videoEl && resumeAt > 0) {
            resumeSwitchRef.current = { time: resumeAt, shouldPlay };
          }

          try {
            const renewedToken = await onRenewStreamToken({ quality: activeQuality || null });
            if (renewedToken) {
              return;
            }
          } catch {
            // Fall through to expired session error below
          }
          setIsBuffering(false);
        }

        setMediaError("Your session expired. Sign in again to stream this lesson.");
        return;
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return;
      }
      setMediaError("Network interruption while loading video. Check your connection and retry.");
      return;
    }

    const code = videoRef.current?.error?.code;
    if (code === 2) {
      setMediaError("Network interruption prevented video playback. Click Retry Video.");
    } else if (code === 3 || code === 4) {
      setMediaError("This video format could not be decoded or the source is unavailable.");
    } else {
      setMediaError("Unable to load lesson video. Verify your connection and retry.");
    }
  }

  function handleRetryLoad() {
    tokenRenewalAttemptsRef.current = 0;
    setMediaError("");
    setIsBuffering(true);
    if (videoRef.current) {
      const resumeAt = currentTime;
      if (resumeAt > 0) {
        resumeSwitchRef.current = { time: resumeAt, shouldPlay: false };
      }
      videoRef.current.load();
    }
  }

  function handleSeekBarMouseMove(event) {
    if (!duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;

    const percent = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
    const time = (percent / 100) * duration;
    const matchedThumb = previewThumbnails.find(
      (item) => time >= item.startSeconds && time <= item.endSeconds
    );
    setHoverInfo({
      percent,
      time,
      thumbnailUrl: matchedThumb?.url || null,
    });
  }

  function handleKeyDown(event) {
    if (
      event.target.tagName === "INPUT" ||
      event.target.tagName === "TEXTAREA" ||
      event.target.tagName === "SELECT" ||
      event.target.isContentEditable
    ) {
      return;
    }

    const key = event.key.toLowerCase();
    if (event.key === " " || key === "k") {
      event.preventDefault();
      togglePlayPause();
    } else if (key === "m") {
      event.preventDefault();
      toggleMute();
    } else if (key === "f") {
      event.preventDefault();
      toggleFullscreen();
    } else if (key === "t" && onToggleTheaterMode) {
      event.preventDefault();
      wakeControls();
      onToggleTheaterMode();
    } else if (key === "p" && pipSupported) {
      event.preventDefault();
      togglePictureInPicture();
    } else if (key === "c" && subtitles.length > 0) {
      event.preventDefault();
      cycleSubtitles();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      stepSeek(5);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      stepSeek(-5);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      wakeControls();
      setPlayerVolume(volume + 0.1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      wakeControls();
      setPlayerVolume(volume - 0.1);
    }
  }

  const progressPercent = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;
  const showControls =
    controlsVisible ||
    !isPlaying ||
    isBuffering ||
    Boolean(effectiveError) ||
    isHoveringControls ||
    showShortcuts;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={() => wakeControls()}
      onMouseLeave={() => scheduleIdleHide(800)}
      onTouchStart={() => wakeControls(3000)}
      aria-label={`Video player: ${title}`}
      className={`relative overflow-hidden rounded-xl border border-slate-300 bg-black shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 dark:border-slate-800 dark:shadow-none ${
        isFullscreen ? "flex h-screen w-screen flex-col justify-center" : ""
      }`}
    >
      <div className={`relative w-full bg-slate-950 ${theaterMode && !isFullscreen ? "max-h-[72vh]" : ""}`}>
        <video
          ref={videoRef}
          src={activeSrc || undefined}
          crossOrigin="use-credentials"
          playsInline
          preload="metadata"
          onClick={togglePlayPause}
          onDoubleClick={toggleFullscreen}
          onLoadStart={() => setIsBuffering(Boolean(activeSrc))}
          onLoadedMetadata={handleLoadedMetadata}
          onLoadedData={() => setIsBuffering(false)}
          onCanPlay={() => setIsBuffering(false)}
          onWaiting={() => setIsBuffering(true)}
          onStalled={() => setIsBuffering(true)}
          onSeeking={() => setIsBuffering(true)}
          onSeeked={() => setIsBuffering(false)}
          onProgress={() => updateBufferedProgress(videoRef.current)}
          onPlay={() => {
            setIsPlaying(true);
            setIsBuffering(false);
            scheduleIdleHide(2500);
          }}
          onPlaying={() => {
            setIsPlaying(true);
            setIsBuffering(false);
            scheduleIdleHide(2500);
          }}
          onPause={handlePause}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleVideoEnded}
          onError={handleMediaError}
          className={`w-full cursor-pointer bg-black object-contain ${
            isFullscreen
              ? "max-h-screen"
              : theaterMode
                ? "aspect-[21/9] max-h-[70vh]"
                : "aspect-video"
          }`}
        >
          {subtitles.map((track) => (
            <track
              key={track.lang}
              kind="subtitles"
              src={track.src}
              srcLang={track.lang}
              label={track.label}
              default={track.lang === activeSubtitle}
            />
          ))}
        </video>

        {resumeBanner && !effectiveError ? (
          <div className="pointer-events-none absolute left-4 top-4 rounded-lg border border-indigo-500/40 bg-slate-950/90 px-3 py-1.5 text-xs font-medium text-indigo-200">
            {resumeBanner}
          </div>
        ) : null}

        {isBuffering && !effectiveError ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/35">
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/80 bg-slate-950/90 px-4 py-2.5 text-xs font-medium text-slate-200">
              <Spinner size="sm" />
              <span>Buffering video...</span>
            </div>
          </div>
        ) : null}

        {!isPlaying && !isBuffering && !effectiveError && !autoplayNext ? (
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label="Play video"
            className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-indigo-600/90 text-white shadow-lg transition hover:scale-105 hover:bg-indigo-500"
          >
            <Play className="ml-0.5 h-6 w-6" />
          </button>
        ) : null}

        {autoplayNext && !effectiveError ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/90 p-6">
            <div className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-center shadow-lg dark:border-slate-700 dark:bg-slate-900">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                Up Next in {autoplayNext.secondsRemaining}s
              </p>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                {autoplayNext.lessonTitle}
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <Button
                  type="button"
                  onClick={autoplayNext.onPlayNow}
                  className="px-4 py-2 text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  Play Now
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={autoplayNext.onCancel}
                  className="px-4 py-2 text-xs"
                >
                  Cancel Autoplay
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {effectiveError ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/95 p-6">
            <div className="w-full max-w-sm space-y-3">
              <Alert variant="error" title="Video Unavailable">
                {effectiveError}
              </Alert>
              {activeSrc ? (
                <Button variant="secondary" onClick={handleRetryLoad} className="w-full">
                  <RotateCcw className="h-4 w-4" />
                  Retry Video
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {showShortcuts ? (
          <div className="absolute bottom-20 right-3 z-20 w-64 rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-xs text-slate-200 shadow-xl">
            <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5 font-semibold text-white">
              <span>Keyboard Shortcuts</span>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <ul className="space-y-1 text-[11px] text-slate-300">
              <li className="flex justify-between">
                <span>Play / Pause</span>
                <kbd className="rounded bg-slate-800 px-1.5">Space / K</kbd>
              </li>
              <li className="flex justify-between">
                <span>Seek -/+ 5s</span>
                <kbd className="rounded bg-slate-800 px-1.5">← / →</kbd>
              </li>
              <li className="flex justify-between">
                <span>Volume +/- 10%</span>
                <kbd className="rounded bg-slate-800 px-1.5">↑ / ↓</kbd>
              </li>
              <li className="flex justify-between">
                <span>Mute</span>
                <kbd className="rounded bg-slate-800 px-1.5">M</kbd>
              </li>
              <li className="flex justify-between">
                <span>Fullscreen</span>
                <kbd className="rounded bg-slate-800 px-1.5">F</kbd>
              </li>
              {onToggleTheaterMode ? (
                <li className="flex justify-between">
                  <span>Theater Mode</span>
                  <kbd className="rounded bg-slate-800 px-1.5">T</kbd>
                </li>
              ) : null}
              {pipSupported ? (
                <li className="flex justify-between">
                  <span>Picture-in-Picture</span>
                  <kbd className="rounded bg-slate-800 px-1.5">P</kbd>
                </li>
              ) : null}
              {subtitles.length > 0 ? (
                <li className="flex justify-between">
                  <span>Cycle Subtitles</span>
                  <kbd className="rounded bg-slate-800 px-1.5">C</kbd>
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>

      <div
        onMouseEnter={() => {
          setIsHoveringControls(true);
          clearIdleTimer();
        }}
        onMouseLeave={() => {
          setIsHoveringControls(false);
          scheduleIdleHide(2000);
        }}
        className={`space-y-2 border-t border-slate-800/80 bg-gradient-to-t from-slate-950 via-slate-950/95 to-slate-900/90 px-3 py-2.5 transition-opacity duration-200 sm:px-4 ${
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div
          className="relative flex items-center py-1"
          onMouseMove={handleSeekBarMouseMove}
          onMouseLeave={() => setHoverInfo(null)}
        >
          {hoverInfo ? (
            <div
              style={{ left: `${clamp(hoverInfo.percent, 8, 92)}%` }}
              className="pointer-events-none absolute -top-9 z-20 -translate-x-1/2 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white shadow"
            >
              {hoverInfo.thumbnailUrl ? (
                <img
                  src={hoverInfo.thumbnailUrl}
                  alt="Timeline preview"
                  className="mb-1 h-14 w-24 rounded object-cover"
                />
              ) : null}
              <span>{formatDuration(hoverInfo.time)}</span>
            </div>
          ) : null}

          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="absolute inset-y-0 left-0 bg-slate-600/80"
              style={{ width: `${bufferedPercent}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-indigo-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek video position"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-white transition hover:bg-slate-700"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>

            <span className="tabular-nums text-slate-300">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Unmute" : "Mute"}
                className="rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volume"
                className="hidden h-1 w-20 cursor-pointer accent-indigo-400 sm:block"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {sources.length > 1 ? (
              <select
                value={activeQuality}
                onChange={handleQualityChange}
                aria-label="Video quality"
                className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 focus:outline-none"
              >
                {sources.map((source) => (
                  <option
                    key={source.quality}
                    value={source.quality}
                    disabled={source.allowed === false}
                    className="bg-slate-900"
                  >
                    {source.allowed === false ? `${source.label} (Upgrade)` : source.label}
                  </option>
                ))}
              </select>
            ) : null}

            {subtitles.length > 0 ? (
              <label className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs">
                <Subtitles className="h-3.5 w-3.5 text-indigo-400" />
                <select
                  value={activeSubtitle}
                  onChange={handleSubtitleChange}
                  aria-label="Subtitles"
                  className="bg-transparent text-xs text-slate-200 focus:outline-none"
                >
                  <option value="off" className="bg-slate-900">
                    Subtitles: Off
                  </option>
                  {subtitles.map((track) => (
                    <option key={track.lang} value={track.lang} className="bg-slate-900">
                      {track.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <select
              value={playbackRate}
              onChange={handleSpeedChange}
              aria-label="Playback speed"
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 focus:outline-none"
            >
              {PLAYBACK_SPEEDS.map((speed) => (
                <option key={speed} value={speed} className="bg-slate-900">
                  {speed}x
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowShortcuts((prev) => !prev)}
              aria-label="Keyboard shortcuts"
              aria-expanded={showShortcuts}
              title="Keyboard shortcuts"
              className="hidden rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white sm:inline-flex"
            >
              <Keyboard className="h-4 w-4" />
            </button>

            {pipSupported ? (
              <button
                type="button"
                onClick={togglePictureInPicture}
                aria-label="Toggle Picture-in-Picture"
                aria-pressed={isPipActive}
                title="Picture-in-Picture (p)"
                className={`rounded-md border p-1.5 transition ${
                  isPipActive
                    ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                    : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                }`}
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            ) : null}

            {onToggleTheaterMode ? (
              <button
                type="button"
                onClick={onToggleTheaterMode}
                aria-label="Toggle theater mode"
                aria-pressed={theaterMode}
                title="Theater mode (t)"
                className={`hidden rounded-md border p-1.5 transition lg:inline-flex ${
                  theaterMode
                    ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                    : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <RectangleHorizontal className="h-4 w-4" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title="Fullscreen (f)"
              className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
