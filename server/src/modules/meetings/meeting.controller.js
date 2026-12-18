import { ApiResponse } from "../../utils/ApiResponse.js";
import * as meetingService from "./meeting.service.js";

function getMeetingNotifier(req) {
  return req.app.get("meetingNotifier") || null;
}

export async function listMyMeetings(req, res) {
  const notifier = getMeetingNotifier(req);
  const meetings = await meetingService.listUserMeetings(req.user._id, (meetingId) =>
    notifier ? notifier.getActiveParticipantCount(meetingId) : 0
  );

  res.status(200).json(
    new ApiResponse(200, { meetings }, "Meetings retrieved successfully")
  );
}

export async function createMeeting(req, res) {
  const meeting = await meetingService.createMeeting({
    user: req.user,
    title: req.body.title,
    maxParticipants: req.body.maxParticipants,
    isLocked: req.body.isLocked,
  });

  res.status(201).json(
    new ApiResponse(201, { meeting }, "Meeting created successfully")
  );
}

export async function getMeetingDetails(req, res) {
  const notifier = getMeetingNotifier(req);
  const activeParticipants = notifier
    ? notifier.getActiveParticipants(req.params.meetingId)
    : [];

  const { meeting } = await meetingService.validateMeetingJoinAccess(
    req.params.meetingId,
    req.user,
    activeParticipants
  );

  const detail = meetingService.serializeMeetingDetail(
    meeting,
    req.user._id,
    activeParticipants.length
  );

  res.status(200).json(
    new ApiResponse(200, { meeting: detail }, "Meeting details retrieved successfully")
  );
}

export async function getMeetingIceServers(req, res) {
  const notifier = getMeetingNotifier(req);
  const activeParticipants = notifier
    ? notifier.getActiveParticipants(req.params.meetingId)
    : [];

  await meetingService.validateMeetingJoinAccess(
    req.params.meetingId,
    req.user,
    activeParticipants
  );

  const iceConfig = meetingService.buildIceServersConfig(req.user._id);

  res.status(200).json(
    new ApiResponse(200, iceConfig, "ICE server configuration retrieved successfully")
  );
}

export async function updateMeetingSettings(req, res) {
  const meeting = await meetingService.updateMeetingSettings({
    meetingId: req.params.meetingId,
    actorUserId: req.user._id,
    isLocked: req.body.isLocked,
    permissions: req.body.permissions,
  });

  const notifier = getMeetingNotifier(req);
  if (notifier) {
    await notifier.syncRoomAfterSettingsChange(meeting);
  }

  const activeCount = notifier ? notifier.getActiveParticipantCount(meeting.meetingId) : 0;

  res.status(200).json(
    new ApiResponse(
      200,
      { meeting: meetingService.serializeMeetingSummary(meeting, req.user._id, activeCount) },
      "Meeting settings updated successfully"
    )
  );
}

export async function endMeeting(req, res) {
  const meeting = await meetingService.endMeeting({
    meetingId: req.params.meetingId,
    actorUserId: req.user._id,
  });

  const notifier = getMeetingNotifier(req);
  if (notifier) {
    notifier.broadcastMeetingEnded(meeting);
  }

  res.status(200).json(
    new ApiResponse(
      200,
      { meeting: meetingService.serializeMeetingSummary(meeting, req.user._id, 0) },
      "Meeting ended for all participants"
    )
  );
}
