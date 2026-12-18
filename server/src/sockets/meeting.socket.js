import { Server } from "socket.io";
import { env } from "../config/env.js";
import { MEETING_ROLES, MEETING_STATUS } from "../models/meeting.model.js";
import { User } from "../models/user.model.js";
import * as meetingService from "../modules/meetings/meeting.service.js";
import { verifyAccessToken } from "../utils/token.js";
import { normalizeMeetingId } from "../validators/meeting.validator.js";

function parseCookieHeader(cookieHeader) {
  if (typeof cookieHeader !== "string" || !cookieHeader.trim()) {
    return {};
  }

  const cookies = {};
  for (const part of cookieHeader.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }
    const key = part.slice(0, separatorIndex).trim();
    const rawValue = part.slice(separatorIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const authHeader = socket.handshake.headers?.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return bearer;
    }
  }

  const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
  return cookies.accessToken || null;
}

function sendAck(ack, payload) {
  if (typeof ack === "function") {
    ack(payload);
  }
}

function toRoomChannel(meetingId) {
  return `meeting:${normalizeMeetingId(meetingId)}`;
}

function toMeetingStatePayload(meeting, activeCount) {
  return {
    meetingId: meeting.meetingId,
    title: meeting.title,
    hostId: meeting.hostId.toString(),
    coHostIds: (meeting.coHostIds || []).map((id) => id.toString()),
    status: meeting.status,
    isLocked: Boolean(meeting.isLocked),
    maxParticipants: meeting.maxParticipants,
    permissions: {
      allowAudio: Boolean(meeting.permissions?.allowAudio),
      allowVideo: Boolean(meeting.permissions?.allowVideo),
      allowScreenShare: Boolean(meeting.permissions?.allowScreenShare),
      allowChat: Boolean(meeting.permissions?.allowChat),
    },
    activeParticipantCount: activeCount,
    startedAt: meeting.startedAt instanceof Date ? meeting.startedAt.toISOString() : meeting.startedAt,
    endedAt: meeting.endedAt instanceof Date ? meeting.endedAt.toISOString() : meeting.endedAt,
  };
}

export function attachMeetingSocketServer(httpServer, options = {}) {
  const io = new Server(httpServer, {
    cors: {
      origin: options.clientUrl || env.corsOrigins,
      credentials: true,
    },
    pingInterval: 10000,
    pingTimeout: 8000,
  });

  // In-memory registry of active socket connections per meetingId.
  // Meeting persistence lives in MongoDB; live peer media/presence stays per process.
  const rooms = new Map();

  function getRoomMap(meetingId) {
    return rooms.get(normalizeMeetingId(meetingId)) || null;
  }

  function getActiveParticipants(meetingId) {
    const room = getRoomMap(meetingId);
    return room ? Array.from(room.values()) : [];
  }

  function getActiveParticipantCount(meetingId) {
    const room = getRoomMap(meetingId);
    return room ? room.size : 0;
  }

  function leaveCurrentRoom(socket, reason = "left") {
    const meetingId = socket.data.meetingId;
    if (!meetingId) {
      return;
    }

    const room = rooms.get(meetingId);
    if (room && room.has(socket.id)) {
      const removed = room.get(socket.id);
      room.delete(socket.id);
      if (room.size === 0) {
        rooms.delete(meetingId);
      }

      socket.leave(toRoomChannel(meetingId));
      io.to(toRoomChannel(meetingId)).emit("participant:left", {
        meetingId,
        socketId: socket.id,
        userId: removed.userId,
        name: removed.name,
        reason,
        activeParticipantCount: room.size,
      });
    }

    socket.data.meetingId = null;
  }

  async function syncRoomAfterSettingsChange(meeting) {
    const room = getRoomMap(meeting.meetingId);
    const channel = toRoomChannel(meeting.meetingId);
    const participants = room ? Array.from(room.values()) : [];

    if (room) {
      for (const participant of participants) {
        participant.role = meetingService.getParticipantRole(meeting, participant.userId);
        const nextPermissions = meetingService.resolveEffectivePermissions(
          meeting,
          participant.userId
        );
        participant.effectivePermissions = nextPermissions;

        let forcedChange = false;
        if (!nextPermissions.canAudio && !participant.isAudioMuted) {
          participant.isAudioMuted = true;
          forcedChange = true;
        }
        if (!nextPermissions.canVideo && !participant.isVideoOff) {
          participant.isVideoOff = true;
          forcedChange = true;
        }
        if (!nextPermissions.canScreenShare && participant.isScreenSharing) {
          participant.isScreenSharing = false;
          forcedChange = true;
        }

        const peerSocket = io.sockets.sockets.get(participant.socketId);
        if (peerSocket) {
          peerSocket.emit("meeting:permissions-updated", {
            meetingId: meeting.meetingId,
            role: participant.role,
            effectivePermissions: nextPermissions,
          });
          if (forcedChange) {
            io.to(channel).emit("participant:media-updated", {
              meetingId: meeting.meetingId,
              socketId: participant.socketId,
              userId: participant.userId,
              isAudioMuted: participant.isAudioMuted,
              isVideoOff: participant.isVideoOff,
              isScreenSharing: participant.isScreenSharing,
            });
          }
        }
      }

      io.to(channel).emit("room:participants", {
        meetingId: meeting.meetingId,
        participants: Array.from(room.values()),
      });
    }

    io.to(channel).emit("meeting:updated", {
      meeting: toMeetingStatePayload(meeting, participants.length),
    });
  }

  function broadcastMeetingEnded(meeting) {
    const meetingId = normalizeMeetingId(meeting.meetingId);
    const channel = toRoomChannel(meetingId);
    const room = rooms.get(meetingId);

    io.to(channel).emit("meeting:ended", {
      meetingId,
      endedAt: meeting.endedAt instanceof Date ? meeting.endedAt.toISOString() : meeting.endedAt,
      message: "The host ended this meeting for all participants",
    });

    if (room) {
      for (const participant of room.values()) {
        const peerSocket = io.sockets.sockets.get(participant.socketId);
        if (peerSocket) {
          peerSocket.leave(channel);
          peerSocket.data.meetingId = null;
        }
      }
      rooms.delete(meetingId);
    }
  }

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error("Authentication required"));
      }

      const decoded = verifyAccessToken(token);
      const user = await User.findById(decoded.sub);
      if (!user || !user.isActive) {
        return next(new Error("Account is unavailable or deactivated"));
      }

      if (typeof decoded.tokenVersion !== "number" || decoded.tokenVersion !== user.tokenVersion) {
        return next(new Error("Invalid or expired access token"));
      }

      if (!user.isEmailVerified) {
        return next(new Error("Please verify your email address to join meetings"));
      }

      socket.data.user = {
        _id: user._id,
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      };
      return next();
    } catch {
      return next(new Error("Invalid or expired access token"));
    }
  });

  io.on("connection", (socket) => {
    socket.on("meeting:join", async (payload = {}, ack) => {
      try {
        const meetingId = normalizeMeetingId(payload?.meetingId);
        const user = socket.data.user;

        if (socket.data.meetingId && socket.data.meetingId !== meetingId) {
          leaveCurrentRoom(socket, "switched");
        }

        const existingParticipants = getActiveParticipants(meetingId);
        const { meeting, role, effectivePermissions } =
          await meetingService.validateMeetingJoinAccess(meetingId, user, existingParticipants);

        if (!rooms.has(meetingId)) {
          rooms.set(meetingId, new Map());
        }
        const room = rooms.get(meetingId);

        // If the same user already has a stale connection in this room (e.g. refresh),
        // close the previous session cleanly before adding the new one.
        for (const [existingSocketId, participant] of room.entries()) {
          if (participant.userId === user.id && existingSocketId !== socket.id) {
            room.delete(existingSocketId);
            const staleSocket = io.sockets.sockets.get(existingSocketId);
            if (staleSocket) {
              staleSocket.data.meetingId = null;
              staleSocket.leave(toRoomChannel(meetingId));
              staleSocket.emit("meeting:replaced", {
                meetingId,
                message: "Session replaced by a newer connection",
              });
            }
            socket.to(toRoomChannel(meetingId)).emit("participant:left", {
              meetingId,
              socketId: existingSocketId,
              userId: participant.userId,
              name: participant.name,
              reason: "reconnected",
              activeParticipantCount: room.size,
            });
          }
        }

        await meetingService.recordParticipantJoined(meetingId, user._id);

        const initialMedia = payload?.initialMedia || {};
        const participantState = {
          socketId: socket.id,
          userId: user.id,
          name: user.name,
          role,
          isAudioMuted: !effectivePermissions.canAudio || Boolean(initialMedia.isAudioMuted),
          isVideoOff: !effectivePermissions.canVideo || Boolean(initialMedia.isVideoOff),
          isScreenSharing: false,
          isHandRaised: false,
          effectivePermissions,
          joinedAt: new Date().toISOString(),
        };

        const peersBeforeJoin = Array.from(room.values());
        room.set(socket.id, participantState);
        socket.data.meetingId = meetingId;
        socket.join(toRoomChannel(meetingId));

        const roomStatePayload = {
          meeting: meetingService.serializeMeetingDetail(meeting, user._id, room.size),
          selfSocketId: socket.id,
          selfParticipant: participantState,
          participants: Array.from(room.values()),
          peers: peersBeforeJoin,
        };

        socket.emit("room:state", roomStatePayload);
        socket.to(toRoomChannel(meetingId)).emit("participant:joined", {
          meetingId,
          participant: participantState,
          activeParticipantCount: room.size,
        });

        sendAck(ack, { ok: true, ...roomStatePayload });
      } catch (error) {
        sendAck(ack, {
          ok: false,
          statusCode: error.statusCode || 400,
          error: error.message || "Unable to join meeting",
        });
      }
    });

    socket.on("meeting:leave", (_payload, ack) => {
      leaveCurrentRoom(socket, "left");
      sendAck(ack, { ok: true });
    });

    socket.on("webrtc:offer", ({ targetSocketId, offer } = {}, ack) => {
      const meetingId = socket.data.meetingId;
      const room = meetingId ? rooms.get(meetingId) : null;
      if (!room || !room.has(socket.id) || !targetSocketId || !room.has(targetSocketId) || !offer) {
        return sendAck(ack, { ok: false, error: "Invalid WebRTC offer target" });
      }

      io.to(targetSocketId).emit("webrtc:offer", {
        meetingId,
        fromSocketId: socket.id,
        fromUserId: socket.data.user.id,
        offer,
      });
      return sendAck(ack, { ok: true });
    });

    socket.on("webrtc:answer", ({ targetSocketId, answer } = {}, ack) => {
      const meetingId = socket.data.meetingId;
      const room = meetingId ? rooms.get(meetingId) : null;
      if (!room || !room.has(socket.id) || !targetSocketId || !room.has(targetSocketId) || !answer) {
        return sendAck(ack, { ok: false, error: "Invalid WebRTC answer target" });
      }

      io.to(targetSocketId).emit("webrtc:answer", {
        meetingId,
        fromSocketId: socket.id,
        fromUserId: socket.data.user.id,
        answer,
      });
      return sendAck(ack, { ok: true });
    });

    socket.on("webrtc:ice-candidate", ({ targetSocketId, candidate } = {}, ack) => {
      const meetingId = socket.data.meetingId;
      const room = meetingId ? rooms.get(meetingId) : null;
      if (!room || !room.has(socket.id) || !targetSocketId || !room.has(targetSocketId) || !candidate) {
        return sendAck(ack, { ok: false, error: "Invalid ICE candidate target" });
      }

      io.to(targetSocketId).emit("webrtc:ice-candidate", {
        meetingId,
        fromSocketId: socket.id,
        fromUserId: socket.data.user.id,
        candidate,
      });
      return sendAck(ack, { ok: true });
    });

    socket.on("media:state", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        const room = meetingId ? rooms.get(meetingId) : null;
        const participant = room?.get(socket.id);
        if (!participant) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        const meeting = await meetingService.findMeetingByCode(meetingId);
        if (meeting.status === MEETING_STATUS.ENDED) {
          return sendAck(ack, { ok: false, error: "Meeting has ended" });
        }

        const permissions = meetingService.resolveEffectivePermissions(meeting, socket.data.user._id);
        participant.effectivePermissions = permissions;

        if (payload.isAudioMuted === false && !permissions.canAudio) {
          return sendAck(ack, { ok: false, error: "Microphone is disabled by the host" });
        }
        if (payload.isVideoOff === false && !permissions.canVideo) {
          return sendAck(ack, { ok: false, error: "Camera is disabled by the host" });
        }
        if (payload.isScreenSharing === true && !permissions.canScreenShare) {
          return sendAck(ack, { ok: false, error: "Screen sharing is disabled by the host" });
        }

        if (typeof payload.isAudioMuted === "boolean") {
          participant.isAudioMuted = payload.isAudioMuted;
        }
        if (typeof payload.isVideoOff === "boolean") {
          participant.isVideoOff = payload.isVideoOff;
        }
        if (typeof payload.isScreenSharing === "boolean") {
          participant.isScreenSharing = payload.isScreenSharing;
        }

        const updatePayload = {
          meetingId,
          socketId: socket.id,
          userId: participant.userId,
          isAudioMuted: participant.isAudioMuted,
          isVideoOff: participant.isVideoOff,
          isScreenSharing: participant.isScreenSharing,
        };
        io.to(toRoomChannel(meetingId)).emit("participant:media-updated", updatePayload);
        return sendAck(ack, { ok: true, ...updatePayload });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to update media state" });
      }
    });

    socket.on("hand:toggle", (payload = {}, ack) => {
      const meetingId = socket.data.meetingId;
      const room = meetingId ? rooms.get(meetingId) : null;
      const participant = room?.get(socket.id);
      if (!participant) {
        return sendAck(ack, { ok: false, error: "Join a meeting first" });
      }

      const nextRaised =
        typeof payload.isHandRaised === "boolean"
          ? payload.isHandRaised
          : !participant.isHandRaised;
      participant.isHandRaised = nextRaised;

      const updatePayload = {
        meetingId,
        socketId: socket.id,
        userId: participant.userId,
        isHandRaised: participant.isHandRaised,
      };
      io.to(toRoomChannel(meetingId)).emit("participant:hand-updated", updatePayload);
      return sendAck(ack, { ok: true, ...updatePayload });
    });

const CHAT_RATE_LIMIT_WINDOW_MS = 10 * 1000;
const CHAT_RATE_LIMIT_MAX_MESSAGES = 8;

function checkSocketChatRateLimit(socket, now = Date.now()) {
  const recent = Array.isArray(socket.data.chatTimestamps)
    ? socket.data.chatTimestamps.filter((ts) => now - ts < CHAT_RATE_LIMIT_WINDOW_MS)
    : [];

  if (recent.length >= CHAT_RATE_LIMIT_MAX_MESSAGES) {
    socket.data.chatTimestamps = recent;
    return false;
  }

  recent.push(now);
  socket.data.chatTimestamps = recent;
  return true;
}

    socket.on("chat:send", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        const room = meetingId ? rooms.get(meetingId) : null;
        if (!room || !room.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        if (!checkSocketChatRateLimit(socket)) {
          return sendAck(ack, {
            ok: false,
            error: "You are sending chat messages too quickly. Please wait a few seconds.",
          });
        }

        const savedMessage = await meetingService.appendMeetingChatMessage({
          meetingId,
          user: socket.data.user,
          message: payload?.message,
        });

        io.to(toRoomChannel(meetingId)).emit("chat:message", {
          meetingId,
          message: savedMessage,
        });
        return sendAck(ack, { ok: true, message: savedMessage });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to send chat message" });
      }
    });

    socket.on("host:mute-participant", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        const room = meetingId ? rooms.get(meetingId) : null;
        if (!room || !room.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        const meeting = await meetingService.findMeetingByCode(meetingId);
        if (!meetingService.isModerator(meeting, socket.data.user._id)) {
          return sendAck(ack, { ok: false, error: "Host or co-host permission required" });
        }

        const targetParticipant = Array.from(room.values()).find(
          (entry) =>
            entry.socketId === payload.targetSocketId || entry.userId === payload.targetUserId
        );
        if (!targetParticipant) {
          return sendAck(ack, { ok: false, error: "Participant is not currently in this meeting" });
        }

        if (
          targetParticipant.role === MEETING_ROLES.HOST &&
          targetParticipant.userId !== socket.data.user.id
        ) {
          return sendAck(ack, { ok: false, error: "Cannot mute the primary host" });
        }

        targetParticipant.isAudioMuted = true;
        io.to(toRoomChannel(meetingId)).emit("participant:media-updated", {
          meetingId,
          socketId: targetParticipant.socketId,
          userId: targetParticipant.userId,
          isAudioMuted: true,
          isVideoOff: targetParticipant.isVideoOff,
          isScreenSharing: targetParticipant.isScreenSharing,
        });
        io.to(targetParticipant.socketId).emit("meeting:muted-by-host", {
          meetingId,
          byUserName: socket.data.user.name,
        });
        return sendAck(ack, { ok: true });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to mute participant" });
      }
    });

    socket.on("host:mute-all", async (_payload, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        const room = meetingId ? rooms.get(meetingId) : null;
        if (!room || !room.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        const meeting = await meetingService.findMeetingByCode(meetingId);
        if (!meetingService.isModerator(meeting, socket.data.user._id)) {
          return sendAck(ack, { ok: false, error: "Host or co-host permission required" });
        }

        const mutedUsers = [];
        for (const participant of room.values()) {
          if (participant.userId === socket.data.user.id || participant.role === MEETING_ROLES.HOST) {
            continue;
          }
          participant.isAudioMuted = true;
          mutedUsers.push(participant.userId);
          io.to(toRoomChannel(meetingId)).emit("participant:media-updated", {
            meetingId,
            socketId: participant.socketId,
            userId: participant.userId,
            isAudioMuted: true,
            isVideoOff: participant.isVideoOff,
            isScreenSharing: participant.isScreenSharing,
          });
          io.to(participant.socketId).emit("meeting:muted-by-host", {
            meetingId,
            byUserName: socket.data.user.name,
          });
        }

        return sendAck(ack, { ok: true, mutedCount: mutedUsers.length });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to mute participants" });
      }
    });

    socket.on("host:remove-participant", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        const room = meetingId ? rooms.get(meetingId) : null;
        if (!room || !room.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        await meetingService.markParticipantRemoved({
          meetingId,
          actorUserId: socket.data.user._id,
          targetUserId: payload?.targetUserId,
        });

        const targets = Array.from(room.values()).filter(
          (entry) => entry.userId === String(payload?.targetUserId || "")
        );

        for (const target of targets) {
          room.delete(target.socketId);
          const targetSocket = io.sockets.sockets.get(target.socketId);
          if (targetSocket) {
            targetSocket.data.meetingId = null;
            targetSocket.leave(toRoomChannel(meetingId));
            targetSocket.emit("meeting:removed", {
              meetingId,
              message: "You were removed from the meeting by a moderator",
            });
          }

          io.to(toRoomChannel(meetingId)).emit("participant:left", {
            meetingId,
            socketId: target.socketId,
            userId: target.userId,
            name: target.name,
            reason: "removed",
            activeParticipantCount: room.size,
          });
        }

        return sendAck(ack, { ok: true });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to remove participant" });
      }
    });

    socket.on("host:toggle-lock", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        if (!meetingId || !rooms.get(meetingId)?.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        const currentMeeting = await meetingService.findMeetingByCode(meetingId);
        const nextLocked =
          typeof payload.isLocked === "boolean" ? payload.isLocked : !currentMeeting.isLocked;

        const updated = await meetingService.updateMeetingSettings({
          meetingId,
          actorUserId: socket.data.user._id,
          isLocked: nextLocked,
        });

        await syncRoomAfterSettingsChange(updated);
        return sendAck(ack, { ok: true, isLocked: updated.isLocked });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to toggle meeting lock" });
      }
    });

    socket.on("host:assign-cohost", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        if (!meetingId || !rooms.get(meetingId)?.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        const updated = await meetingService.assignCoHost({
          meetingId,
          actorUserId: socket.data.user._id,
          targetUserId: payload?.targetUserId,
          isCoHost: Boolean(payload?.isCoHost),
        });

        await syncRoomAfterSettingsChange(updated);
        return sendAck(ack, {
          ok: true,
          coHostIds: updated.coHostIds.map((id) => id.toString()),
        });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to assign co-host" });
      }
    });

    socket.on("host:update-permissions", async (payload = {}, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        if (!meetingId || !rooms.get(meetingId)?.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        let updated;
        if (payload?.permissions) {
          updated = await meetingService.updateMeetingSettings({
            meetingId,
            actorUserId: socket.data.user._id,
            permissions: payload.permissions,
          });
        }

        if (payload?.targetUserId && payload?.participantPermissions) {
          updated = await meetingService.updateParticipantPermissions({
            meetingId,
            actorUserId: socket.data.user._id,
            targetUserId: payload.targetUserId,
            permissions: payload.participantPermissions,
          });
        }

        if (!updated) {
          return sendAck(ack, { ok: false, error: "No permissions provided" });
        }

        await syncRoomAfterSettingsChange(updated);
        return sendAck(ack, { ok: true });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to update permissions" });
      }
    });

    socket.on("host:end-meeting", async (_payload, ack) => {
      try {
        const meetingId = socket.data.meetingId;
        if (!meetingId || !rooms.get(meetingId)?.has(socket.id)) {
          return sendAck(ack, { ok: false, error: "Join a meeting first" });
        }

        const ended = await meetingService.endMeeting({
          meetingId,
          actorUserId: socket.data.user._id,
        });

        broadcastMeetingEnded(ended);
        return sendAck(ack, { ok: true });
      } catch (error) {
        return sendAck(ack, { ok: false, error: error.message || "Unable to end meeting" });
      }
    });

    socket.on("disconnect", () => {
      leaveCurrentRoom(socket, "disconnected");
    });
  });

  return {
    io,
    getActiveParticipants,
    getActiveParticipantCount,
    syncRoomAfterSettingsChange,
    broadcastMeetingEnded,
  };
}
