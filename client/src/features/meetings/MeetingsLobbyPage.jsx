import axios from "axios";
import {
  Check,
  Copy,
  Lock,
  LogIn,
  PlusCircle,
  Power,
  Users,
  Video,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { extractApiError } from "@/services/api";
import {
  createMeeting,
  endMeetingById,
  fetchMyMeetings,
  getShareableMeetingUrl,
  parseMeetingIdInput,
} from "./meetings.api";

export function MeetingsLobbyPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [title, setTitle] = useState("");
  const [maxParticipants, setMaxParticipants] = useState(6);
  const [startLocked, setStartLocked] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [endingId, setEndingId] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    fetchMyMeetings(controller.signal)
      .then((payload) => {
        setMeetings(payload.data?.meetings || []);
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          setListError(extractApiError(err, "Unable to load meetings.").message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  async function handleCreateMeeting(event) {
    event.preventDefault();
    setCreateError("");
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setCreateError("Meeting title must be at least 3 characters.");
      return;
    }

    setCreating(true);
    try {
      const payload = await createMeeting({
        title: cleanTitle,
        maxParticipants: Number(maxParticipants),
        isLocked: startLocked,
      });
      const created = payload.data?.meeting;
      if (created?.meetingId) {
        navigate(`/meetings/${created.meetingId}`);
      }
    } catch (err) {
      setCreateError(extractApiError(err, "Could not create meeting.").message);
    } finally {
      setCreating(false);
    }
  }

  function handleJoinSubmit(event) {
    event.preventDefault();
    setJoinError("");
    const parsedId = parseMeetingIdInput(joinInput);
    if (!/^ls-[a-z0-9]{4}-[a-z0-9]{4}$/.test(parsedId)) {
      setJoinError("Enter a valid meeting code (e.g. ls-ab12-cd34) or shareable meeting URL.");
      return;
    }
    navigate(`/meetings/${parsedId}`);
  }

  async function handleCopyLink(meetingId) {
    try {
      await navigator.clipboard.writeText(getShareableMeetingUrl(meetingId));
      setCopiedId(meetingId);
      setTimeout(() => {
        setCopiedId((current) => (current === meetingId ? "" : current));
      }, 2000);
    } catch {
      setListError("Clipboard access denied. Copy the meeting link directly from the address bar.");
    }
  }

  async function handleEndMeeting(meetingId) {
    setEndingId(meetingId);
    setListError("");
    try {
      const payload = await endMeetingById(meetingId);
      const updated = payload.data?.meeting;
      setMeetings((prev) =>
        prev.map((item) => (item.meetingId === meetingId ? { ...item, ...updated } : item))
      );
    } catch (err) {
      setListError(extractApiError(err, "Unable to end meeting.").message);
    } finally {
      setEndingId("");
    }
  }

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Real-Time Collaboration"
        title="Live Video Meetings"
        icon={Video}
        description="Start a 1-on-1 study call or small-group WebRTC meeting (up to 8 participants). Share invite links with verified LearnStream members."
      />

      {location.state?.notice ? <Alert variant="info">{location.state.notice}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={PlusCircle}
            title="Create a New Meeting"
            description="Generate an instant room link with configurable participant limits and lock controls."
          />
          <CardBody>
            <form onSubmit={handleCreateMeeting} className="space-y-4">
              {createError ? <Alert variant="error">{createError}</Alert> : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="meeting-title"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Meeting Title
                </label>
                <input
                  id="meeting-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. MERN Capstone Doubt Clearing"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="meeting-max-participants"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Participant Limit
                  </label>
                  <select
                    id="meeting-max-participants"
                    value={maxParticipants}
                    onChange={(event) => setMaxParticipants(Number(event.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    <option value={2}>2 (1-on-1 Call)</option>
                    <option value={4}>4 (Small Study Group)</option>
                    <option value={6}>6 (Recommended Mesh)</option>
                    <option value={8}>8 (Max P2P Group)</option>
                  </select>
                </div>

                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={startLocked}
                      onChange={(event) => setStartLocked(event.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 bg-white text-indigo-600 dark:border-slate-600 dark:bg-slate-800 dark:text-indigo-500"
                    />
                    Start meeting locked
                  </label>
                </div>
              </div>

              <Button type="submit" loading={creating} className="w-full">
                <Video className="h-4 w-4" />
                {creating ? "Creating Meeting..." : "Create & Open Meeting"}
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            icon={LogIn}
            title="Join by Code or Shareable Link"
            description="Paste an invite link or code like ls-xxxx-yyyy to enter the pre-join studio."
          />
          <CardBody className="flex flex-1 flex-col justify-between">
            <form onSubmit={handleJoinSubmit} className="flex flex-1 flex-col justify-between space-y-4">
              <div className="space-y-4">
                {joinError ? <Alert variant="error">{joinError}</Alert> : null}

                <div className="space-y-1.5">
                  <label
                    htmlFor="join-meeting-input"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Meeting ID or Invite URL
                  </label>
                  <input
                    id="join-meeting-input"
                    type="text"
                    value={joinInput}
                    onChange={(event) => setJoinInput(event.target.value)}
                    placeholder="ls-xxxx-yyyy or http://.../meetings/ls-xxxx-yyyy"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500"
                  />
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  WebRTC peer-to-peer rooms require an authenticated, verified LearnStream account.
                  Desktop browsers on standard networks connect directly via STUN.
                </p>
              </div>

              <Button type="submit" variant="secondary" className="w-full">
                <LogIn className="h-4 w-4" />
                Join Meeting Room
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader icon={Users} title={`Your Meetings (${meetings.length})`} />
        <CardBody>
          {listError ? <Alert variant="error" className="mb-4">{listError}</Alert> : null}

          {loading ? (
            <div className="flex min-h-[140px] items-center justify-center">
              <Spinner label="Loading your meetings..." />
            </div>
          ) : meetings.length === 0 ? (
            <EmptyState
              icon={Video}
              title="No meetings yet"
              description="Create a room above or join with an invite code from a study peer."
            />
          ) : (
            <div className="space-y-3">
              {meetings.map((item) => {
                const isActive = item.status === "active";
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {item.title}
                        </span>
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 font-mono text-xs text-indigo-700 dark:bg-slate-800 dark:text-indigo-300">
                          {item.meetingId}
                        </span>
                        <Badge variant={isActive ? "success" : "neutral"} size="sm">
                          {isActive ? "Active" : "Ended"}
                        </Badge>
                        {item.isLocked ? (
                          <Badge variant="warning" size="sm">
                            <Lock className="h-3 w-3" />
                            Locked
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {item.activeParticipantCount} / {item.maxParticipants} live
                        </span>
                        <span className="capitalize">Role: {item.myRole}</span>
                        <span>Started: {new Date(item.startedAt).toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isActive ? (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleCopyLink(item.meetingId)}
                          >
                            {copiedId === item.meetingId ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy Link
                              </>
                            )}
                          </Button>
                          <Link
                            to={`/meetings/${item.meetingId}`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Enter Room
                          </Link>
                          {item.myRole === "host" ? (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              loading={endingId === item.meetingId}
                              onClick={() => handleEndMeeting(item.meetingId)}
                            >
                              <Power className="h-3.5 w-3.5" />
                              End
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
