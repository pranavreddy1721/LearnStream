import crypto from "node:crypto";
import { env } from "../../config/env.js";
import {
  DEFAULT_MEETING_PERMISSIONS,
  MEETING_ROLES,
  MEETING_STATUS,
  Meeting,
} from "../../models/meeting.model.js";
import { ApiError } from "../../utils/ApiError.js";
import {
  MEETING_ID_PATTERN,
  normalizeMeetingId,
} from "../../validators/meeting.validator.js";

const MEETING_CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const MAX_CHAT_HISTORY = 200;

function randomSegment(length) {
  const bytes = crypto.randomBytes(length);
  let output = "";
  for (let i = 0; i < length; i += 1) {
    output += MEETING_CODE_ALPHABET[bytes[i] % MEETING_CODE_ALPHABET.length];
  }
  return output;
}

export async function generateUniqueMeetingId() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `ls-${randomSegment(4)}-${randomSegment(4)}`;
    const exists = await Meeting.exists({ meetingId: candidate });
    if (!exists) {
      return candidate;
    }
  }
  throw new ApiError(500, "Could not generate a unique meeting ID");
}

function toIdString(value) {
  if (!value) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "object" && value._id) {
    return value._id.toString();
  }
  return value.toString();
}

export function isPrimaryHost(meeting, userId) {
  return toIdString(meeting.hostId) === toIdString(userId);
}

export function isCoHost(meeting, userId) {
  const target = toIdString(userId);
  return (meeting.coHostIds || []).some((id) => toIdString(id) === target);
}

export function isModerator(meeting, userId) {
  return isPrimaryHost(meeting, userId) || isCoHost(meeting, userId);
}

export function getParticipantRole(meeting, userId) {
  if (isPrimaryHost(meeting, userId)) {
    return MEETING_ROLES.HOST;
  }
  if (isCoHost(meeting, userId)) {
    return MEETING_ROLES.COHOST;
  }
  return MEETING_ROLES.PARTICIPANT;
}

export function resolveEffectivePermissions(meeting, userId) {
  if (isModerator(meeting, userId)) {
    return {
      canAudio: true,
      canVideo: true,
      canScreenShare: true,
      canChat: true,
    };
  }

  const roomDefaults = {
    ...DEFAULT_MEETING_PERMISSIONS,
    ...(meeting.permissions?.toObject ? meeting.permissions.toObject() : meeting.permissions),
  };

  const target = toIdString(userId);
  const override = (meeting.participantPermissions || []).find(
    (entry) => toIdString(entry.userId) === target
  );

  return {
    canAudio: override?.canAudio ?? Boolean(roomDefaults.allowAudio),
    canVideo: override?.canVideo ?? Boolean(roomDefaults.allowVideo),
    canScreenShare: override?.canScreenShare ?? Boolean(roomDefaults.allowScreenShare),
    canChat: override?.canChat ?? Boolean(roomDefaults.allowChat),
  };
}

export function serializeChatMessage(entry) {
  return {
    id: toIdString(entry._id),
    senderId: toIdString(entry.senderId),
    senderName: entry.senderName,
    senderRole: entry.senderRole,
    message: entry.message,
    sentAt: entry.sentAt instanceof Date ? entry.sentAt.toISOString() : entry.sentAt,
  };
}

export function serializeMeetingSummary(meeting, currentUserId, activeCount = 0) {
  const role = getParticipantRole(meeting, currentUserId);
  const roomPermissions = {
    ...DEFAULT_MEETING_PERMISSIONS,
    ...(meeting.permissions?.toObject ? meeting.permissions.toObject() : meeting.permissions),
  };

  return {
    id: toIdString(meeting._id),
    meetingId: meeting.meetingId,
    title: meeting.title,
    hostId: toIdString(meeting.hostId),
    coHostIds: (meeting.coHostIds || []).map((id) => toIdString(id)),
    status: meeting.status,
    isLocked: Boolean(meeting.isLocked),
    maxParticipants: meeting.maxParticipants,
    permissions: roomPermissions,
    myRole: role,
    effectivePermissions: resolveEffectivePermissions(meeting, currentUserId),
    activeParticipantCount: activeCount,
    startedAt: meeting.startedAt instanceof Date ? meeting.startedAt.toISOString() : meeting.startedAt,
    endedAt: meeting.endedAt instanceof Date ? meeting.endedAt.toISOString() : meeting.endedAt,
  };
}

export function serializeMeetingDetail(meeting, currentUserId, activeCount = 0) {
  return {
    ...serializeMeetingSummary(meeting, currentUserId, activeCount),
    chatMessages: (meeting.chatMessages || []).map(serializeChatMessage),
  };
}

export async function findMeetingByCode(rawMeetingId) {
  const meetingId = normalizeMeetingId(rawMeetingId);
  if (!MEETING_ID_PATTERN.test(meetingId)) {
    throw new ApiError(400, "Invalid meeting ID format");
  }

  const meeting = await Meeting.findOne({ meetingId });
  if (!meeting) {
    throw new ApiError(404, "Meeting not found");
  }

  return meeting;
}

export async function createMeeting({ user, title, maxParticipants = 6, isLocked = false }) {
  const meetingId = await generateUniqueMeetingId();
  const meeting = await Meeting.create({
    meetingId,
    title,
    hostId: user._id,
    maxParticipants,
    isLocked: Boolean(isLocked),
    participantHistoryIds: [user._id],
    startedAt: new Date(),
  });

  return serializeMeetingSummary(meeting, user._id, 0);
}

export async function listUserMeetings(userId, getActiveCount = () => 0) {
  const meetings = await Meeting.find({
    $or: [
      { hostId: userId },
      { coHostIds: userId },
      { participantHistoryIds: userId },
    ],
  })
    .select("-chatMessages")
    .sort({ startedAt: -1 })
    .limit(20);

  return meetings.map((meeting) =>
    serializeMeetingSummary(meeting, userId, getActiveCount(meeting.meetingId))
  );
}

export async function validateMeetingJoinAccess(rawMeetingId, user, activeParticipants = []) {
  const meeting = await findMeetingByCode(rawMeetingId);

  if (meeting.status === MEETING_STATUS.ENDED) {
    throw new ApiError(410, "This meeting has already ended");
  }

  const callerId = toIdString(user._id);
  const wasRemoved = (meeting.removedUserIds || []).some((id) => toIdString(id) === callerId);
  if (wasRemoved) {
    throw new ApiError(403, "You were removed from this meeting and cannot rejoin");
  }

  if (meeting.isLocked && !isModerator(meeting, callerId)) {
    throw new ApiError(403, "This meeting is locked by the host");
  }

  const otherActiveParticipants = activeParticipants.filter(
    (participant) => toIdString(participant.userId) !== callerId
  );

  if (otherActiveParticipants.length >= meeting.maxParticipants) {
    throw new ApiError(
      403,
      `This meeting has reached its limit of ${meeting.maxParticipants} participants`
    );
  }

  return {
    meeting,
    role: getParticipantRole(meeting, callerId),
    effectivePermissions: resolveEffectivePermissions(meeting, callerId),
  };
}

export async function recordParticipantJoined(meetingId, userId) {
  await Meeting.updateOne(
    { meetingId: normalizeMeetingId(meetingId) },
    { $addToSet: { participantHistoryIds: userId } }
  );
}

export async function updateMeetingSettings({ meetingId, actorUserId, isLocked, permissions }) {
  const meeting = await findMeetingByCode(meetingId);

  if (meeting.status === MEETING_STATUS.ENDED) {
    throw new ApiError(410, "Cannot update settings for an ended meeting");
  }

  if (!isModerator(meeting, actorUserId)) {
    throw new ApiError(403, "Only the host or co-host can change meeting settings");
  }

  if (typeof isLocked === "boolean") {
    meeting.isLocked = isLocked;
  }

  if (permissions && typeof permissions === "object") {
    for (const key of ["allowAudio", "allowVideo", "allowScreenShare", "allowChat"]) {
      if (typeof permissions[key] === "boolean") {
        meeting.permissions[key] = permissions[key];
      }
    }
  }

  await meeting.save();
  return meeting;
}

export async function assignCoHost({ meetingId, actorUserId, targetUserId, isCoHost: makeCoHost }) {
  const meeting = await findMeetingByCode(meetingId);

  if (meeting.status === MEETING_STATUS.ENDED) {
    throw new ApiError(410, "Cannot update roles in an ended meeting");
  }

  if (!isPrimaryHost(meeting, actorUserId)) {
    throw new ApiError(403, "Only the primary host can assign or remove co-hosts");
  }

  const target = toIdString(targetUserId);
  if (!target || target === toIdString(meeting.hostId)) {
    throw new ApiError(400, "Cannot change the primary host role");
  }

  const wasRemoved = (meeting.removedUserIds || []).some((id) => toIdString(id) === target);
  if (wasRemoved) {
    throw new ApiError(400, "Cannot assign co-host role to a removed participant");
  }

  if (makeCoHost) {
    if (!isCoHost(meeting, target)) {
      meeting.coHostIds.push(target);
    }
  } else {
    meeting.coHostIds = (meeting.coHostIds || []).filter((id) => toIdString(id) !== target);
  }

  await meeting.save();
  return meeting;
}

export async function updateParticipantPermissions({
  meetingId,
  actorUserId,
  targetUserId,
  permissions,
}) {
  const meeting = await findMeetingByCode(meetingId);

  if (meeting.status === MEETING_STATUS.ENDED) {
    throw new ApiError(410, "Cannot update permissions in an ended meeting");
  }

  if (!isModerator(meeting, actorUserId)) {
    throw new ApiError(403, "Only the host or co-host can update participant permissions");
  }

  const target = toIdString(targetUserId);
  if (!target) {
    throw new ApiError(400, "Target user ID is required");
  }

  if (isPrimaryHost(meeting, target)) {
    throw new ApiError(403, "Cannot restrict the primary host permissions");
  }

  if (isCoHost(meeting, target) && !isPrimaryHost(meeting, actorUserId)) {
    throw new ApiError(403, "Only the primary host can modify co-host permissions");
  }

  const allowedKeys = ["canAudio", "canVideo", "canScreenShare", "canChat"];
  let entry = (meeting.participantPermissions || []).find(
    (item) => toIdString(item.userId) === target
  );

  if (!entry) {
    entry = { userId: target, canAudio: null, canVideo: null, canScreenShare: null, canChat: null };
    meeting.participantPermissions.push(entry);
    entry = meeting.participantPermissions[meeting.participantPermissions.length - 1];
  }

  for (const key of allowedKeys) {
    if (permissions && (typeof permissions[key] === "boolean" || permissions[key] === null)) {
      entry[key] = permissions[key];
    }
  }

  await meeting.save();
  return meeting;
}

export async function markParticipantRemoved({ meetingId, actorUserId, targetUserId }) {
  const meeting = await findMeetingByCode(meetingId);

  if (meeting.status === MEETING_STATUS.ENDED) {
    throw new ApiError(410, "Meeting has already ended");
  }

  if (!isModerator(meeting, actorUserId)) {
    throw new ApiError(403, "Only the host or co-host can remove participants");
  }

  const actor = toIdString(actorUserId);
  const target = toIdString(targetUserId);

  if (!target || target === actor) {
    throw new ApiError(400, "Use leave meeting instead of removing yourself");
  }

  if (isPrimaryHost(meeting, target)) {
    throw new ApiError(403, "The primary host cannot be removed");
  }

  if (isCoHost(meeting, target) && !isPrimaryHost(meeting, actor)) {
    throw new ApiError(403, "Only the primary host can remove a co-host");
  }

  const alreadyRemoved = (meeting.removedUserIds || []).some((id) => toIdString(id) === target);
  if (!alreadyRemoved) {
    meeting.removedUserIds.push(target);
  }
  meeting.coHostIds = (meeting.coHostIds || []).filter((id) => toIdString(id) !== target);

  await meeting.save();
  return meeting;
}

export async function appendMeetingChatMessage({ meetingId, user, message }) {
  const cleanMessage = typeof message === "string" ? message.trim() : "";
  if (!cleanMessage || cleanMessage.length > 500) {
    throw new ApiError(400, "Chat message must be between 1 and 500 characters");
  }

  const meeting = await findMeetingByCode(meetingId);

  if (meeting.status === MEETING_STATUS.ENDED) {
    throw new ApiError(410, "Cannot send messages in an ended meeting");
  }

  const callerId = toIdString(user._id);
  const wasRemoved = (meeting.removedUserIds || []).some((id) => toIdString(id) === callerId);
  if (wasRemoved) {
    throw new ApiError(403, "Removed participants cannot send chat messages");
  }

  const effectivePermissions = resolveEffectivePermissions(meeting, callerId);
  if (!effectivePermissions.canChat) {
    throw new ApiError(403, "Chat is disabled for you by the host");
  }

  const chatEntry = {
    senderId: user._id,
    senderName: user.name,
    senderRole: getParticipantRole(meeting, callerId),
    message: cleanMessage,
    sentAt: new Date(),
  };

  const updated = await Meeting.findOneAndUpdate(
    { _id: meeting._id, status: { $ne: MEETING_STATUS.ENDED } },
    {
      $push: {
        chatMessages: {
          $each: [chatEntry],
          $slice: -MAX_CHAT_HISTORY,
        },
      },
    },
    { returnDocument: "after", select: { chatMessages: { $slice: -1 } } }
  );

  if (!updated || updated.chatMessages.length === 0) {
    throw new ApiError(410, "Cannot send messages in an ended meeting");
  }

  const savedEntry = updated.chatMessages[updated.chatMessages.length - 1];
  return serializeChatMessage(savedEntry);
}

export function buildIceServersConfig(userId, webrtcConfig = env.webrtc) {
  const iceServers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const turnUrls = webrtcConfig?.turnUrls || [];
  let turnConfigured = false;
  const ttlSeconds = webrtcConfig?.turnCredentialTtlSeconds || 3600;

  if (turnUrls.length > 0 && webrtcConfig?.turnSecret) {
    const expiryTimestamp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const username = `${expiryTimestamp}:${userId.toString()}`;
    const credential = crypto
      .createHmac("sha1", webrtcConfig.turnSecret)
      .update(username)
      .digest("base64");

    iceServers.push({
      urls: turnUrls,
      username,
      credential,
    });
    turnConfigured = true;
  } else if (
    turnUrls.length > 0 &&
    webrtcConfig?.turnStaticUsername &&
    webrtcConfig?.turnStaticCredential
  ) {
    iceServers.push({
      urls: turnUrls,
      username: webrtcConfig.turnStaticUsername,
      credential: webrtcConfig.turnStaticCredential,
    });
    turnConfigured = true;
  }

  return {
    iceServers,
    turnConfigured,
    ttlSeconds,
  };
}

export async function endMeeting({ meetingId, actorUserId }) {
  const meeting = await findMeetingByCode(meetingId);

  if (!isPrimaryHost(meeting, actorUserId)) {
    throw new ApiError(403, "Only the host can end this meeting for everyone");
  }

  if (meeting.status !== MEETING_STATUS.ENDED) {
    meeting.status = MEETING_STATUS.ENDED;
    meeting.endedAt = new Date();
    await meeting.save();
  }

  return meeting;
}
