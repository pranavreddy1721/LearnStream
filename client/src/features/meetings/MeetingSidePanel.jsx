import {
  Crown,
  Hand,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Shield,
  ShieldOff,
  Unlock,
  UserMinus,
  Users,
  VideoOff,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";

function PermissionCheckbox({ label, checked, onChange }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-800 dark:text-indigo-500"
      />
    </label>
  );
}

export function MeetingSidePanel({
  activeTab,
  onTabChange,
  participants,
  selfUserId,
  myRole,
  meeting,
  effectivePermissions,
  chatMessages,
  onSendMessage,
  onMuteParticipant,
  onMuteAll,
  onRemoveParticipant,
  onToggleLock,
  onAssignCoHost,
  onUpdatePermissions,
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const isHost = myRole === "host";
  const isModerator = myRole === "host" || myRole === "cohost";
  const roomPermissions = meeting?.permissions || {
    allowAudio: true,
    allowVideo: true,
    allowScreenShare: true,
    allowChat: true,
  };

  async function handleChatSubmit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !effectivePermissions.canChat) {
      return;
    }

    setSending(true);
    try {
      const ok = await onSendMessage(text);
      if (ok) {
        setDraft("");
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <aside className="flex h-full flex-col rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
      <div className="grid grid-cols-2 border-b border-slate-200 p-1.5 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onTabChange("chat")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            activeTab === "chat"
              ? "bg-slate-200/80 text-slate-900 dark:bg-slate-800 dark:text-white"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Chat ({chatMessages.length})
        </button>
        <button
          type="button"
          onClick={() => onTabChange("people")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            activeTab === "people"
              ? "bg-slate-200/80 text-slate-900 dark:bg-slate-800 dark:text-white"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          People ({participants.length})
        </button>
      </div>

      {activeTab === "chat" ? (
        <div className="flex min-h-[340px] flex-1 flex-col">
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {chatMessages.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No chat messages yet. Start the conversation below.
              </p>
            ) : (
              chatMessages.map((msg) => {
                const isOwn = msg.senderId === selfUserId;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      isOwn
                        ? "border-indigo-300 bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/10"
                        : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/70"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {msg.senderName}
                        {msg.senderRole === "host" ? " (Host)" : ""}
                        {msg.senderRole === "cohost" ? " (Co-Host)" : ""}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {msg.sentAt ? new Date(msg.sentAt).toLocaleTimeString() : ""}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">
                      {msg.message}
                    </p>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleChatSubmit} className="border-t border-slate-200 p-3 dark:border-slate-800">
            {!effectivePermissions.canChat ? (
              <p className="mb-2 text-xs text-amber-700 dark:text-amber-300">
                Chat is currently disabled for your account by a moderator.
              </p>
            ) : null}
            <div className="flex gap-2">
              <input
                type="text"
                value={draft}
                maxLength={500}
                disabled={!effectivePermissions.canChat || sending}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={
                  effectivePermissions.canChat ? "Send a message..." : "Chat disabled by host"
                }
                aria-label="Meeting chat message"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <Button
                type="submit"
                disabled={!effectivePermissions.canChat || !draft.trim() || sending}
                className="px-3 py-2"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5" />
              </Button>
            </div>
          </form>
        </div>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          {isModerator ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                  Host Controls
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={onMuteAll}
                    className="px-2.5 py-1 text-xs"
                  >
                    Mute All
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onToggleLock(!meeting?.isLocked)}
                    className="px-2.5 py-1 text-xs"
                  >
                    {meeting?.isLocked ? (
                      <>
                        <Unlock className="h-3 w-3" />
                        Unlock
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3" />
                        Lock
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <PermissionCheckbox
                  label="Allow Mics"
                  checked={roomPermissions.allowAudio}
                  onChange={(checked) =>
                    onUpdatePermissions({ permissions: { allowAudio: checked } })
                  }
                />
                <PermissionCheckbox
                  label="Allow Cameras"
                  checked={roomPermissions.allowVideo}
                  onChange={(checked) =>
                    onUpdatePermissions({ permissions: { allowVideo: checked } })
                  }
                />
                <PermissionCheckbox
                  label="Allow Screen Share"
                  checked={roomPermissions.allowScreenShare}
                  onChange={(checked) =>
                    onUpdatePermissions({ permissions: { allowScreenShare: checked } })
                  }
                />
                <PermissionCheckbox
                  label="Allow Chat"
                  checked={roomPermissions.allowChat}
                  onChange={(checked) =>
                    onUpdatePermissions({ permissions: { allowChat: checked } })
                  }
                />
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            {participants.map((person) => {
              const isSelf = person.userId === selfUserId;
              const canModerateTarget =
                isModerator &&
                !isSelf &&
                person.role !== "host" &&
                (isHost || person.role !== "cohost");

              return (
                <div
                  key={person.socketId}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">
                        {person.name}
                        {isSelf ? " (You)" : ""}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {person.role === "host" ? (
                          <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300">
                            <Crown className="h-3 w-3" /> Host
                          </span>
                        ) : null}
                        {person.role === "cohost" ? (
                          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-300">
                            <Shield className="h-3 w-3" /> Co-Host
                          </span>
                        ) : null}
                        {person.isHandRaised ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                            <Hand className="h-3 w-3" /> Hand raised
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      {person.isAudioMuted ? (
                        <MicOff className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
                      ) : (
                        <Mic className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {person.isVideoOff ? (
                        <VideoOff className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      ) : null}
                    </div>
                  </div>

                  {canModerateTarget ? (
                    <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-800/80">
                      <div className="flex flex-wrap gap-1.5">
                        {!person.isAudioMuted ? (
                          <button
                            type="button"
                            onClick={() => onMuteParticipant(person.userId)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <MicOff className="h-3 w-3" />
                            Mute
                          </button>
                        ) : null}

                        {isHost ? (
                          <button
                            type="button"
                            onClick={() => onAssignCoHost(person.userId, person.role !== "cohost")}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-200 dark:hover:bg-slate-700"
                          >
                            {person.role === "cohost" ? (
                              <>
                                <ShieldOff className="h-3 w-3" />
                                Remove Co-Host
                              </>
                            ) : (
                              <>
                                <Shield className="h-3 w-3" />
                                Make Co-Host
                              </>
                            )}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => onRemoveParticipant(person.userId)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
                        >
                          <UserMinus className="h-3 w-3" />
                          Remove
                        </button>
                      </div>

                      {person.role === "participant" ? (
                        <div className="grid grid-cols-2 gap-1 text-[11px]">
                          <label className="flex items-center justify-between rounded border border-slate-200 px-2 py-1 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                            <span>Mic</span>
                            <input
                              type="checkbox"
                              checked={Boolean(person.effectivePermissions?.canAudio)}
                              onChange={(event) =>
                                onUpdatePermissions({
                                  targetUserId: person.userId,
                                  participantPermissions: { canAudio: event.target.checked },
                                })
                              }
                            />
                          </label>
                          <label className="flex items-center justify-between rounded border border-slate-200 px-2 py-1 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                            <span>Cam</span>
                            <input
                              type="checkbox"
                              checked={Boolean(person.effectivePermissions?.canVideo)}
                              onChange={(event) =>
                                onUpdatePermissions({
                                  targetUserId: person.userId,
                                  participantPermissions: { canVideo: event.target.checked },
                                })
                              }
                            />
                          </label>
                          <label className="flex items-center justify-between rounded border border-slate-200 px-2 py-1 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                            <span>Share</span>
                            <input
                              type="checkbox"
                              checked={Boolean(person.effectivePermissions?.canScreenShare)}
                              onChange={(event) =>
                                onUpdatePermissions({
                                  targetUserId: person.userId,
                                  participantPermissions: { canScreenShare: event.target.checked },
                                })
                              }
                            />
                          </label>
                          <label className="flex items-center justify-between rounded border border-slate-200 px-2 py-1 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                            <span>Chat</span>
                            <input
                              type="checkbox"
                              checked={Boolean(person.effectivePermissions?.canChat)}
                              onChange={(event) =>
                                onUpdatePermissions({
                                  targetUserId: person.userId,
                                  participantPermissions: { canChat: event.target.checked },
                                })
                              }
                            />
                          </label>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
