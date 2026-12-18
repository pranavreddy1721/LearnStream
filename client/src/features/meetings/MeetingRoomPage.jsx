import axios from "axios";
import {
  Camera,
  Check,
  Clock,
  Copy,
  Hand,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Power,
  RefreshCw,
  Users,
  Video,
  VideoOff,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Button } from "@/components/common/Button";
import { Spinner } from "@/components/common/Spinner";
import { useAuth } from "@/features/auth/useAuth";
import { extractApiError } from "@/services/api";
import { fetchMeetingDetails, getShareableMeetingUrl } from "./meetings.api";
import { MeetingSidePanel } from "./MeetingSidePanel";
import { ParticipantTile } from "./ParticipantTile";
import { useMeetingCall } from "./useMeetingCall";
import { formatMeetingDuration } from "./webrtcConfig";

const CONNECTION_BADGES = {
  prejoin: {
    label: "Ready to join",
    tone: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  connecting: {
    label: "Connecting...",
    tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  },
  connected: {
    label: "Connected",
    tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  reconnecting: {
    label: "Reconnecting...",
    tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  },
  disconnected: {
    label: "Disconnected",
    tone: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200",
  },
  removed: {
    label: "Removed",
    tone: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200",
  },
  ended: {
    label: "Meeting Ended",
    tone: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

export function MeetingRoomPage() {
  const { meetingId } = useParams();
  return <MeetingRoomContent key={meetingId} meetingId={meetingId} />;
}

function MeetingRoomContent({ meetingId }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const selfUserId = user?._id || user?.id || "";

  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState("");
  const [loadedMeeting, setLoadedMeeting] = useState(null);

  const [panelTab, setPanelTab] = useState("chat");
  const [panelOpen, setPanelOpen] = useState(true);
  const [pinnedSocketId, setPinnedSocketId] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmEndAll, setConfirmEndAll] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastSeenChatCount, setLastSeenChatCount] = useState(0);

  const prejoinVideoRef = useRef(null);

  const call = useMeetingCall({
    meetingId,
    initialMeeting: loadedMeeting,
  });

  const activeMeeting = call.meeting || loadedMeeting;

  useEffect(() => {
    const controller = new AbortController();

    fetchMeetingDetails(meetingId, controller.signal)
      .then((payload) => {
        const nextMeeting = payload.data?.meeting || null;
        setLoadedMeeting(nextMeeting);
        setLastSeenChatCount(nextMeeting?.chatMessages?.length || 0);
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setInitialError(extractApiError(err, "Unable to open this meeting.").message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInitialLoading(false);
        }
      });

    return () => controller.abort();
  }, [meetingId]);

  const { initializeLocalMedia } = call;
  useEffect(() => {
    if (!loadedMeeting || initialError) {
      return;
    }
    initializeLocalMedia();
  }, [loadedMeeting, initialError, initializeLocalMedia]);

  useEffect(() => {
    if (prejoinVideoRef.current && call.connectionStatus === "prejoin") {
      prejoinVideoRef.current.srcObject = call.localPreviewStream || null;
    }
  }, [call.localPreviewStream, call.connectionStatus]);

  useEffect(() => {
    if (!activeMeeting?.startedAt || activeMeeting?.status === "ended") {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeMeeting?.startedAt, activeMeeting?.status]);

  function handleSelectPanelTab(nextTab) {
    setLastSeenChatCount(call.chatMessages.length);
    setPanelTab(nextTab);
  }

  const unreadChatCount = useMemo(() => {
    if (panelOpen && panelTab === "chat") {
      return 0;
    }
    return Math.max(0, call.chatMessages.length - lastSeenChatCount);
  }, [panelOpen, panelTab, call.chatMessages.length, lastSeenChatCount]);

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(getShareableMeetingUrl(meetingId));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      call.setNoticeMessage("Copy the meeting link from your browser address bar.");
    }
  }

  async function handleLeave() {
    await call.leaveMeeting();
    navigate("/meetings", {
      replace: true,
      state: { notice: `You left meeting "${activeMeeting?.title || meetingId}".` },
    });
  }

  async function handleEndForAll() {
    const ack = await call.endMeetingForAll();
    if (!ack?.ok) {
      call.setErrorMessage(ack?.error || "Unable to end meeting");
      setConfirmEndAll(false);
      return;
    }
    call.teardownCall();
    navigate("/meetings", {
      replace: true,
      state: { notice: `Ended meeting "${activeMeeting?.title || meetingId}" for everyone.` },
    });
  }

  if (initialLoading) {
    return (
      <div className="flex items-center gap-3 py-16 text-sm text-slate-600 dark:text-slate-300">
        <Spinner />
        <span>Verifying meeting access...</span>
      </div>
    );
  }

  if (initialError) {
    return (
      <section className="mx-auto max-w-xl space-y-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Cannot Enter Meeting</h1>
        <Alert variant="error">{initialError}</Alert>
        <Link
          to="/meetings"
          className="inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Back to Meetings
        </Link>
      </section>
    );
  }

  if (call.connectionStatus === "ended" || call.connectionStatus === "removed") {
    return (
      <section className="mx-auto max-w-xl space-y-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          {call.connectionStatus === "ended" ? "Meeting Ended" : "Removed from Meeting"}
        </h1>
        <Alert variant={call.connectionStatus === "ended" ? "info" : "error"}>
          {call.errorMessage || "You are no longer in this meeting."}
        </Alert>
        <Link
          to="/meetings"
          className="inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Return to Meetings Lobby
        </Link>
      </section>
    );
  }

  if (call.connectionStatus === "prejoin") {
    return (
      <section className="ls-enter mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {activeMeeting?.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Meeting ID:{" "}
              <span className="font-mono text-indigo-600 dark:text-indigo-300">{meetingId}</span> ·
              Role: <span className="capitalize">{activeMeeting?.myRole}</span> ·{" "}
              {activeMeeting?.activeParticipantCount || 0} / {activeMeeting?.maxParticipants} active
            </p>
          </div>
          <Button type="button" variant="secondary" onClick={handleCopyShareLink}>
            {copiedLink ? <Check className="h-4 w-4 text-emerald-500 dark:text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copiedLink ? "Link Copied" : "Copy Shareable Link"}
          </Button>
        </div>

        {call.mediaNotice ? <Alert variant="warning">{call.mediaNotice}</Alert> : null}
        {call.errorMessage ? <Alert variant="error">{call.errorMessage}</Alert> : null}

        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none lg:col-span-3">
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-slate-950 dark:border-slate-800">
              <video
                ref={prejoinVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  call.localPreviewStream && !call.isVideoOff ? "block" : "hidden"
                }`}
              />
              {!call.localPreviewStream || call.isVideoOff ? (
                <div className="flex flex-col items-center gap-2 text-slate-400">
                  <VideoOff className="h-8 w-8" />
                  <span className="text-xs">Camera preview off</span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={call.isAudioMuted ? "secondary" : "primary"}
                  disabled={!call.effectivePermissions.canAudio}
                  onClick={call.toggleAudio}
                >
                  {call.isAudioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {call.isAudioMuted ? "Unmute Mic" : "Mute Mic"}
                </Button>
                <Button
                  type="button"
                  variant={call.isVideoOff ? "secondary" : "primary"}
                  disabled={!call.effectivePermissions.canVideo}
                  onClick={call.toggleVideo}
                >
                  {call.isVideoOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  {call.isVideoOff ? "Start Camera" : "Stop Camera"}
                </Button>
                <Button type="button" variant="secondary" onClick={call.initializeLocalMedia}>
                  <RefreshCw className="h-4 w-4" />
                  Retry Devices
                </Button>
              </div>

              {call.cameras.length > 0 ? (
                <select
                  aria-label="Select camera"
                  value={call.selectedCameraId}
                  onChange={(event) => call.switchCamera(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {call.cameras.map((cam, index) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label || `Camera ${index + 1}`}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col justify-between space-y-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none lg:col-span-2">
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Ready to join?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Joining as <span className="font-medium text-slate-900 dark:text-white">{user?.name}</span>.
              </p>
              {activeMeeting?.isLocked ? (
                <Alert variant="warning">
                  This meeting is currently locked. As {activeMeeting.myRole}, you can still join.
                </Alert>
              ) : null}
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <li>• Peer-to-peer WebRTC media over Socket.IO signaling</li>
                <li>• Screen sharing & live chat enabled based on host permissions</li>
                <li>• Hardware-less listen/view mode supported if no camera is attached</li>
              </ul>
            </div>

            <div className="space-y-2">
              <Button type="button" onClick={call.joinRoom} className="w-full">
                <Video className="h-4 w-4" />
                Join Meeting Now
              </Button>
              <Link
                to="/meetings"
                className="block rounded-lg border border-slate-300 bg-white py-2 text-center text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const badge = CONNECTION_BADGES[call.connectionStatus] || CONNECTION_BADGES.connecting;
  const durationLabel = formatMeetingDuration(activeMeeting?.startedAt, nowMs);
  const effectiveList =
    call.participants.length > 0
      ? call.participants
      : [
          {
            socketId: call.selfSocketId || "local",
            userId: selfUserId,
            name: user?.name || "You",
            role: call.myRole,
            isAudioMuted: call.isAudioMuted,
            isVideoOff: call.isVideoOff,
            isScreenSharing: call.isScreenSharing,
            isHandRaised: call.isHandRaised,
          },
        ];

  const pinnedParticipant = effectiveList.find((item) => item.socketId === pinnedSocketId) || null;
  const gridParticipants = pinnedParticipant
    ? effectiveList.filter((item) => item.socketId !== pinnedParticipant.socketId)
    : effectiveList;

  const gridColsClass =
    gridParticipants.length <= 1
      ? "grid-cols-1"
      : gridParticipants.length === 2
        ? "grid-cols-1 md:grid-cols-2"
        : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
              {activeMeeting?.title}
            </h1>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>
              {call.connectionStatus === "connected" ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {badge.label}
            </span>
            {activeMeeting?.isLocked ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                <Lock className="h-3 w-3" />
                Locked
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono text-indigo-600 dark:text-indigo-300">{meetingId}</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {durationLabel}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {effectiveList.length} / {activeMeeting?.maxParticipants || 6} participants
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={handleCopyShareLink} className="text-xs">
            {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedLink ? "Link Copied" : "Share Link"}
          </Button>
          {call.connectionStatus === "disconnected" ? (
            <Button type="button" onClick={call.joinRoom} className="text-xs">
              <RefreshCw className="h-3.5 w-3.5" />
              Reconnect
            </Button>
          ) : null}
        </div>
      </div>

      {call.mediaNotice ? <Alert variant="warning">{call.mediaNotice}</Alert> : null}
      {call.noticeMessage ? <Alert variant="info">{call.noticeMessage}</Alert> : null}
      {call.errorMessage ? <Alert variant="error">{call.errorMessage}</Alert> : null}

      <div className={`grid gap-4 ${panelOpen ? "lg:grid-cols-4" : "grid-cols-1"}`}>
        <div className={`${panelOpen ? "lg:col-span-3" : ""} min-w-0 space-y-3`}>
          {pinnedParticipant ? (
            <div className="space-y-3">
              <ParticipantTile
                participant={pinnedParticipant}
                stream={
                  pinnedParticipant.socketId === call.selfSocketId
                    ? call.localPreviewStream
                    : call.remoteStreams[pinnedParticipant.socketId]
                }
                isLocal={pinnedParticipant.socketId === call.selfSocketId}
                isPinned
                onTogglePin={() => setPinnedSocketId(null)}
              />
              {gridParticipants.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {gridParticipants.map((person) => {
                    const isLocal = person.socketId === call.selfSocketId;
                    return (
                      <ParticipantTile
                        key={person.socketId}
                        participant={person}
                        stream={isLocal ? call.localPreviewStream : call.remoteStreams[person.socketId]}
                        isLocal={isLocal}
                        onTogglePin={() => setPinnedSocketId(person.socketId)}
                      />
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : (
            <div className={`grid gap-3 ${gridColsClass}`}>
              {effectiveList.map((person) => {
                const isLocal = person.socketId === call.selfSocketId;
                return (
                  <ParticipantTile
                    key={person.socketId}
                    participant={person}
                    stream={isLocal ? call.localPreviewStream : call.remoteStreams[person.socketId]}
                    isLocal={isLocal}
                    onTogglePin={() => setPinnedSocketId(person.socketId)}
                  />
                );
              })}
            </div>
          )}
        </div>

        {panelOpen ? (
          <div className="min-w-0 lg:col-span-1">
            <MeetingSidePanel
              activeTab={panelTab}
              onTabChange={handleSelectPanelTab}
              participants={effectiveList}
              selfUserId={selfUserId}
              myRole={call.myRole}
              meeting={activeMeeting}
              effectivePermissions={call.effectivePermissions}
              chatMessages={call.chatMessages}
              onSendMessage={call.sendChatMessage}
              onMuteParticipant={call.muteParticipant}
              onMuteAll={call.muteAllParticipants}
              onRemoveParticipant={call.removeParticipant}
              onToggleLock={call.toggleMeetingLock}
              onAssignCoHost={call.assignCoHost}
              onUpdatePermissions={call.updateMeetingPermissions}
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={call.isAudioMuted ? "secondary" : "primary"}
            disabled={!call.effectivePermissions.canAudio && call.isAudioMuted}
            onClick={call.toggleAudio}
            title={call.effectivePermissions.canAudio ? "Toggle microphone" : "Microphone disabled by host"}
          >
            {call.isAudioMuted ? (
              <MicOff className="h-4 w-4 text-rose-500 dark:text-rose-300" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
            {call.isAudioMuted ? "Unmute" : "Mute"}
          </Button>

          <Button
            type="button"
            variant={call.isVideoOff ? "secondary" : "primary"}
            disabled={!call.effectivePermissions.canVideo && call.isVideoOff}
            onClick={call.toggleVideo}
            title={call.effectivePermissions.canVideo ? "Toggle camera" : "Camera disabled by host"}
          >
            {call.isVideoOff ? (
              <VideoOff className="h-4 w-4 text-rose-500 dark:text-rose-300" />
            ) : (
              <Video className="h-4 w-4" />
            )}
            {call.isVideoOff ? "Start Video" : "Stop Video"}
          </Button>

          {call.cameras.length > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950">
              <Camera className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <select
                aria-label="Switch camera"
                value={call.selectedCameraId}
                onChange={(event) => call.switchCamera(event.target.value)}
                className="max-w-[140px] bg-transparent text-xs text-slate-800 focus:outline-none dark:text-slate-200"
              >
                {call.cameras.map((cam, index) => (
                  <option key={cam.deviceId} value={cam.deviceId} className="bg-white dark:bg-slate-900">
                    {cam.label || `Camera ${index + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <Button
            type="button"
            variant={call.isScreenSharing ? "primary" : "secondary"}
            disabled={!call.effectivePermissions.canScreenShare && !call.isScreenSharing}
            onClick={call.toggleScreenShare}
            title={
              call.effectivePermissions.canScreenShare
                ? "Share screen"
                : "Screen sharing disabled by host"
            }
          >
            {call.isScreenSharing ? (
              <>
                <MonitorOff className="h-4 w-4" />
                Stop Share
              </>
            ) : (
              <>
                <MonitorUp className="h-4 w-4" />
                Share Screen
              </>
            )}
          </Button>

          <Button
            type="button"
            variant={call.isHandRaised ? "primary" : "secondary"}
            onClick={call.toggleHandRaise}
          >
            <Hand className="h-4 w-4" />
            {call.isHandRaised ? "Lower Hand" : "Raise Hand"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setLastSeenChatCount(call.chatMessages.length);
              if (panelOpen && panelTab === "chat") {
                setPanelOpen(false);
              } else {
                setPanelTab("chat");
                setPanelOpen(true);
              }
            }}
          >
            <MessageSquare className="h-4 w-4" />
            Chat
            {unreadChatCount > 0 ? (
              <span className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadChatCount}
              </span>
            ) : null}
          </Button>

          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (panelTab === "chat") {
                setLastSeenChatCount(call.chatMessages.length);
              }
              if (panelOpen && panelTab === "people") {
                setPanelOpen(false);
              } else {
                setPanelTab("people");
                setPanelOpen(true);
              }
            }}
          >
            <Users className="h-4 w-4" />
            People ({effectiveList.length})
          </Button>

          <Button
            type="button"
            variant="danger"
            onClick={handleLeave}
          >
            <PhoneOff className="h-4 w-4" />
            Leave
          </Button>

          {call.myRole === "host" ? (
            confirmEndAll ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400 bg-rose-50 px-2.5 py-1 dark:border-rose-500/60 dark:bg-rose-950/60">
                <span className="text-xs text-rose-800 dark:text-rose-200">End for all?</span>
                <button
                  type="button"
                  onClick={handleEndForAll}
                  className="rounded bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEndAll(false)}
                  className="rounded bg-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmEndAll(true)}
              >
                <Power className="h-4 w-4" />
                End for All
              </Button>
            )
          ) : null}
        </div>
      </div>
    </section>
  );
}
