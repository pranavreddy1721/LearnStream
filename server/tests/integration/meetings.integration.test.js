import assert from "node:assert/strict";
import http from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";
import { io as createSocketClient } from "socket.io-client";

process.env.NODE_ENV = "test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/learnstream_test_meetings";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_characters_long_1";
process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_characters_long_2";
process.env.MAIL_TRANSPORT = "json";

const { createApp } = await import("../../src/app.js");
const { connectDB, disconnectDB } = await import("../../src/config/db.js");
const { Meeting } = await import("../../src/models/meeting.model.js");
const { OtpToken } = await import("../../src/models/otpToken.model.js");
const { User } = await import("../../src/models/user.model.js");
const { attachMeetingSocketServer } = await import("../../src/sockets/meeting.socket.js");

function extractOtpFromMail(mail) {
  const match = /\b(\d{6})\b/.exec(mail.text);
  assert.ok(match);
  return match[1];
}

function waitForSocketEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);

    function onEvent(payload) {
      clearTimeout(timer);
      resolve(payload);
    }

    socket.once(eventName, onEvent);
  });
}

function connectTestSocket(baseUrl, accessToken) {
  return new Promise((resolve, reject) => {
    const socket = createSocketClient(baseUrl, {
      transports: ["websocket"],
      forceNew: true,
      reconnection: false,
      auth: accessToken ? { token: accessToken } : undefined,
    });

    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("Socket connection timed out"));
    }, 4000);

    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });

    socket.once("connect_error", (err) => {
      clearTimeout(timer);
      socket.close();
      reject(err);
    });
  });
}

function emitWithAck(socket, eventName, payload = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Ack timeout for ${eventName}`)), 4000);
    socket.emit(eventName, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function clearMeetingCollections() {
  await Promise.all([
    Meeting.deleteMany({}),
    User.deleteMany({}),
    OtpToken.deleteMany({}),
  ]);
}

before(async () => {
  const connected = await connectDB();
  assert.equal(connected, true, "Test MongoDB must be reachable");
  await Promise.all([Meeting.syncIndexes(), User.syncIndexes()]);
});

after(async () => {
  await clearMeetingCollections();
  await disconnectDB();
});

describe("Module 5: Real-Time Video Calling & Meeting Moderation", () => {
  let httpServer;
  let meetingSocketApi;
  let baseUrl;
  const sentEmails = [];
  const openSockets = [];

  before(async () => {
    const app = createApp({
      authLimiters: {
        register: { limit: 100 },
        login: { limit: 100 },
        refresh: { limit: 100 },
        otp: { limit: 100 },
      },
      meetingLimiter: { limit: 100 },
      mailSender: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `test-mail-${sentEmails.length}` };
      },
    });

    httpServer = http.createServer(app);
    meetingSocketApi = attachMeetingSocketServer(httpServer);
    app.set("meetingNotifier", meetingSocketApi);

    await new Promise((resolve) => {
      httpServer.listen(0, "127.0.0.1", resolve);
    });
    const { port } = httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    for (const sock of openSockets) {
      sock.disconnect();
    }
    if (meetingSocketApi?.io) {
      await new Promise((resolve) => meetingSocketApi.io.close(resolve));
    }
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
  });

  beforeEach(async () => {
    sentEmails.length = 0;
    while (openSockets.length > 0) {
      const sock = openSockets.pop();
      sock.disconnect();
    }
    await clearMeetingCollections();
  });

  async function registerAndVerifyUser({ name, email, verified = true }) {
    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password: "Password123",
      }),
    });
    const regJson = await res.json();
    assert.equal(res.status, 201);

    if (!verified) {
      return { user: regJson.data.user, accessToken: regJson.data.accessToken };
    }

    const otp = extractOtpFromMail(sentEmails[sentEmails.length - 1]);
    const verifyRes = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp }),
    });
    const verifyJson = await verifyRes.json();
    assert.equal(verifyRes.status, 200);

    return {
      user: {
        ...verifyJson.data.user,
        id: verifyJson.data.user._id || verifyJson.data.user.id,
      },
      accessToken: regJson.data.accessToken,
    };
  }

  async function trackSocket(accessToken) {
    const sock = await connectTestSocket(baseUrl, accessToken);
    openSockets.push(sock);
    return sock;
  }

  it("prevents unauthenticated, unverified, malformed, and unknown meeting access", async () => {
    const unverified = await registerAndVerifyUser({
      name: "Unverified User",
      email: "unverified@example.com",
      verified: false,
    });
    const verified = await registerAndVerifyUser({
      name: "Verified Host",
      email: "host@example.com",
      verified: true,
    });

    const anonRes = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Unauthorized Meeting" }),
    });
    assert.equal(anonRes.status, 401);

    const unverifiedRes = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${unverified.accessToken}`,
      },
      body: JSON.stringify({ title: "Unverified Meeting" }),
    });
    assert.equal(unverifiedRes.status, 403);

    await assert.rejects(() => connectTestSocket(baseUrl, null), /Authentication required/);
    await assert.rejects(
      () => connectTestSocket(baseUrl, unverified.accessToken),
      /verify your email/i
    );

    const invalidIdRes = await fetch(`${baseUrl}/api/v1/meetings/bad_id!`, {
      headers: { Authorization: `Bearer ${verified.accessToken}` },
    });
    assert.equal(invalidIdRes.status, 400);

    const missingRes = await fetch(`${baseUrl}/api/v1/meetings/ls-aaaa-bbbb`, {
      headers: { Authorization: `Bearer ${verified.accessToken}` },
    });
    assert.equal(missingRes.status, 404);
  });

  it("supports two users joining, WebRTC signaling, media controls, screen share, chat, and raise hand", async () => {
    const alice = await registerAndVerifyUser({
      name: "Alice Host",
      email: "alice@example.com",
    });
    const bob = await registerAndVerifyUser({
      name: "Bob Learner",
      email: "bob@example.com",
    });

    const createRes = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ title: "React Hooks Workshop", maxParticipants: 4 }),
    });
    const createJson = await createRes.json();
    assert.equal(createRes.status, 201);
    const meetingId = createJson.data.meeting.meetingId;
    assert.match(meetingId, /^ls-[a-z0-9]{4}-[a-z0-9]{4}$/);

    const aliceSocket = await trackSocket(alice.accessToken);
    const bobSocket = await trackSocket(bob.accessToken);

    const aliceJoinAck = await emitWithAck(aliceSocket, "meeting:join", {
      meetingId,
      initialMedia: { isAudioMuted: false, isVideoOff: false },
    });
    assert.equal(aliceJoinAck.ok, true);
    assert.equal(aliceJoinAck.participants.length, 1);

    const peerJoinedPromise = waitForSocketEvent(aliceSocket, "participant:joined");
    const bobJoinAck = await emitWithAck(bobSocket, "meeting:join", {
      meetingId,
      initialMedia: { isAudioMuted: true, isVideoOff: false },
    });
    assert.equal(bobJoinAck.ok, true);
    assert.equal(bobJoinAck.participants.length, 2);

    const peerJoinedEvent = await peerJoinedPromise;
    assert.equal(peerJoinedEvent.participant.userId, bob.user.id);
    assert.equal(peerJoinedEvent.activeParticipantCount, 2);

    // WebRTC Offer / Answer / ICE relay
    const offerPromise = waitForSocketEvent(aliceSocket, "webrtc:offer");
    const offerAck = await emitWithAck(bobSocket, "webrtc:offer", {
      targetSocketId: aliceSocket.id,
      offer: { type: "offer", sdp: "v=0-fake-offer-sdp" },
    });
    assert.equal(offerAck.ok, true);
    const relayedOffer = await offerPromise;
    assert.equal(relayedOffer.fromSocketId, bobSocket.id);
    assert.equal(relayedOffer.offer.sdp, "v=0-fake-offer-sdp");

    const answerPromise = waitForSocketEvent(bobSocket, "webrtc:answer");
    const answerAck = await emitWithAck(aliceSocket, "webrtc:answer", {
      targetSocketId: bobSocket.id,
      answer: { type: "answer", sdp: "v=0-fake-answer-sdp" },
    });
    assert.equal(answerAck.ok, true);
    const relayedAnswer = await answerPromise;
    assert.equal(relayedAnswer.answer.sdp, "v=0-fake-answer-sdp");

    const icePromise = waitForSocketEvent(aliceSocket, "webrtc:ice-candidate");
    await emitWithAck(bobSocket, "webrtc:ice-candidate", {
      targetSocketId: aliceSocket.id,
      candidate: { candidate: "candidate:1 1 udp 2122260223 127.0.0.1 50000 typ host" },
    });
    const relayedIce = await icePromise;
    assert.match(relayedIce.candidate.candidate, /typ host/);

    // Cross-room / invalid target rejected
    const badTargetAck = await emitWithAck(bobSocket, "webrtc:offer", {
      targetSocketId: "non-existent-socket",
      offer: { type: "offer", sdp: "bad" },
    });
    assert.equal(badTargetAck.ok, false);

    // Media toggles & screen share sync
    const mediaPromise = waitForSocketEvent(aliceSocket, "participant:media-updated");
    const mediaAck = await emitWithAck(bobSocket, "media:state", {
      isAudioMuted: false,
      isScreenSharing: true,
    });
    assert.equal(mediaAck.ok, true);
    const mediaEvent = await mediaPromise;
    assert.equal(mediaEvent.isAudioMuted, false);
    assert.equal(mediaEvent.isScreenSharing, true);

    // Raise hand
    const handPromise = waitForSocketEvent(aliceSocket, "participant:hand-updated");
    const handAck = await emitWithAck(bobSocket, "hand:toggle", { isHandRaised: true });
    assert.equal(handAck.ok, true);
    const handEvent = await handPromise;
    assert.equal(handEvent.isHandRaised, true);

    // Real-time chat
    const chatPromise = waitForSocketEvent(aliceSocket, "chat:message");
    const chatAck = await emitWithAck(bobSocket, "chat:send", {
      message: "Hello everyone from Bob!",
    });
    assert.equal(chatAck.ok, true);
    const chatEvent = await chatPromise;
    assert.equal(chatEvent.message.senderName, "Bob Learner");
    assert.equal(chatEvent.message.message, "Hello everyone from Bob!");
  });

  it("supports multiple participants, capacity limit, disconnect/reconnect, and full host moderation", async () => {
    const alice = await registerAndVerifyUser({ name: "Alice Host", email: "m-alice@example.com" });
    const bob = await registerAndVerifyUser({ name: "Bob Peer", email: "m-bob@example.com" });
    const charlie = await registerAndVerifyUser({
      name: "Charlie Peer",
      email: "m-charlie@example.com",
    });
    const dave = await registerAndVerifyUser({ name: "Dave Late", email: "m-dave@example.com" });

    const createRes = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ title: "Group Study Session", maxParticipants: 3 }),
    });
    const { data } = await createRes.json();
    const meetingId = data.meeting.meetingId;

    const aliceSocket = await trackSocket(alice.accessToken);
    const bobSocket = await trackSocket(bob.accessToken);
    const charlieSocket = await trackSocket(charlie.accessToken);
    const daveSocket = await trackSocket(dave.accessToken);

    assert.equal((await emitWithAck(aliceSocket, "meeting:join", { meetingId })).ok, true);
    assert.equal((await emitWithAck(bobSocket, "meeting:join", { meetingId })).ok, true);
    assert.equal((await emitWithAck(charlieSocket, "meeting:join", { meetingId })).ok, true);

    // 4th participant blocked due to maxParticipants=3
    const fullAck = await emitWithAck(daveSocket, "meeting:join", { meetingId });
    assert.equal(fullAck.ok, false);
    assert.match(fullAck.error, /reached its limit/i);

    // Non-host cannot mute, lock, or assign co-host
    const unauthMute = await emitWithAck(bobSocket, "host:mute-participant", {
      targetUserId: charlie.user.id,
    });
    assert.equal(unauthMute.ok, false);

    // Host promotes Bob to Co-Host
    const [bobPerms, coHostAck] = await Promise.all([
      waitForSocketEvent(bobSocket, "meeting:permissions-updated"),
      emitWithAck(aliceSocket, "host:assign-cohost", {
        targetUserId: bob.user.id,
        isCoHost: true,
      }),
    ]);
    assert.equal(coHostAck.ok, true);
    assert.equal(bobPerms.role, "cohost");

    // Co-host Bob mutes Charlie
    const mutedNoticePromise = waitForSocketEvent(charlieSocket, "meeting:muted-by-host");
    const muteAck = await emitWithAck(bobSocket, "host:mute-participant", {
      targetUserId: charlie.user.id,
    });
    assert.equal(muteAck.ok, true);
    const mutedNotice = await mutedNoticePromise;
    assert.equal(mutedNotice.byUserName, "Bob Peer");

    // Host restricts Charlie's chat + screen share permissions
    const charliePermsPromise = waitForSocketEvent(charlieSocket, "meeting:permissions-updated");
    const restrictAck = await emitWithAck(aliceSocket, "host:update-permissions", {
      targetUserId: charlie.user.id,
      participantPermissions: { canChat: false, canScreenShare: false },
    });
    assert.equal(restrictAck.ok, true);
    const updatedCharliePerms = await charliePermsPromise;
    assert.equal(updatedCharliePerms.effectivePermissions.canChat, false);

    const blockedChat = await emitWithAck(charlieSocket, "chat:send", { message: "Should fail" });
    assert.equal(blockedChat.ok, false);
    assert.match(blockedChat.error, /disabled/i);

    const blockedShare = await emitWithAck(charlieSocket, "media:state", {
      isScreenSharing: true,
    });
    assert.equal(blockedShare.ok, false);
    assert.match(blockedShare.error, /disabled/i);

    // Charlie disconnects and reconnects cleanly
    const leftPromise = waitForSocketEvent(aliceSocket, "participant:left");
    charlieSocket.disconnect();
    const leftEvent = await leftPromise;
    assert.equal(leftEvent.userId, charlie.user.id);

    const charlieReconnected = await trackSocket(charlie.accessToken);
    const rejoinAck = await emitWithAck(charlieReconnected, "meeting:join", { meetingId });
    assert.equal(rejoinAck.ok, true);
    assert.equal(rejoinAck.participants.length, 3);
    assert.equal(rejoinAck.selfParticipant.effectivePermissions.canChat, false);

    // Host locks meeting; Dave blocked from joining even if capacity opens
    const lockAck = await emitWithAck(aliceSocket, "host:toggle-lock", { isLocked: true });
    assert.equal(lockAck.ok, true);
    assert.equal(lockAck.isLocked, true);

    // Host removes Charlie; Charlie kicked and cannot rejoin even when unlocked
    const removedPromise = waitForSocketEvent(charlieReconnected, "meeting:removed");
    const removeAck = await emitWithAck(aliceSocket, "host:remove-participant", {
      targetUserId: charlie.user.id,
    });
    assert.equal(removeAck.ok, true);
    await removedPromise;

    const lockedJoinAck = await emitWithAck(daveSocket, "meeting:join", { meetingId });
    assert.equal(lockedJoinAck.ok, false);
    assert.match(lockedJoinAck.error, /locked/i);

    await emitWithAck(aliceSocket, "host:toggle-lock", { isLocked: false });

    const charlieRejoinBlocked = await emitWithAck(charlieReconnected, "meeting:join", { meetingId });
    assert.equal(charlieRejoinBlocked.ok, false);
    assert.match(charlieRejoinBlocked.error, /removed/i);

    // Co-host cannot end meeting for everyone; only Host can
    const coHostEndAck = await emitWithAck(bobSocket, "host:end-meeting");
    assert.equal(coHostEndAck.ok, false);

    const endedPromise = waitForSocketEvent(bobSocket, "meeting:ended");
    const hostEndAck = await emitWithAck(aliceSocket, "host:end-meeting");
    assert.equal(hostEndAck.ok, true);
    const endedEvent = await endedPromise;
    assert.equal(endedEvent.meetingId, meetingId);

    // Subsequent HTTP detail check returns 410 Gone
    const afterEndRes = await fetch(`${baseUrl}/api/v1/meetings/${meetingId}`, {
      headers: { Authorization: `Bearer ${dave.accessToken}` },
    });
    assert.equal(afterEndRes.status, 410);
  });

  it("syncs REST settings/end endpoints with connected sockets and enforces rate limits", async () => {
    const alice = await registerAndVerifyUser({
      name: "Alice REST",
      email: "rest-alice@example.com",
    });
    const bob = await registerAndVerifyUser({
      name: "Bob REST",
      email: "rest-bob@example.com",
    });

    const createRes = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ title: "REST Sync Check" }),
    });
    const { data } = await createRes.json();
    const meetingId = data.meeting.meetingId;

    const aliceSocket = await trackSocket(alice.accessToken);
    const bobSocket = await trackSocket(bob.accessToken);
    assert.equal((await emitWithAck(aliceSocket, "meeting:join", { meetingId })).ok, true);
    assert.equal((await emitWithAck(bobSocket, "meeting:join", { meetingId })).ok, true);

    const updatedPromise = waitForSocketEvent(bobSocket, "meeting:updated");
    const patchRes = await fetch(`${baseUrl}/api/v1/meetings/${meetingId}/settings`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        isLocked: true,
        permissions: { allowChat: false },
      }),
    });
    assert.equal(patchRes.status, 200);
    const updatedEvent = await updatedPromise;
    assert.equal(updatedEvent.meeting.isLocked, true);
    assert.equal(updatedEvent.meeting.permissions.allowChat, false);

    const endedPromise = waitForSocketEvent(bobSocket, "meeting:ended");
    const endRes = await fetch(`${baseUrl}/api/v1/meetings/${meetingId}/end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    assert.equal(endRes.status, 200);
    await endedPromise;
  });

  it("delivers ICE/TURN config only to authorized participants and handles concurrent chat bursts safely", async () => {
    const host = await registerAndVerifyUser({ name: "Host Ice", email: "host-ice@example.com" });
    const guest = await registerAndVerifyUser({ name: "Guest Ice", email: "guest-ice@example.com" });

    const createRes = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${host.accessToken}`,
      },
      body: JSON.stringify({ title: "ICE & Chat Room", maxParticipants: 4 }),
    });
    const createJson = await createRes.json();
    assert.equal(createRes.status, 201);
    const meetingId = createJson.data.meeting.meetingId;

    const unauthIceRes = await fetch(`${baseUrl}/api/v1/meetings/${meetingId}/ice-servers`);
    assert.equal(unauthIceRes.status, 401);

    const iceRes = await fetch(`${baseUrl}/api/v1/meetings/${meetingId}/ice-servers`, {
      headers: { Authorization: `Bearer ${guest.accessToken}` },
    });
    const iceJson = await iceRes.json();
    assert.equal(iceRes.status, 200);
    assert.ok(Array.isArray(iceJson.data.iceServers));
    assert.ok(iceJson.data.iceServers.length >= 2);

    const hostSocket = await trackSocket(host.accessToken);
    const guestSocket = await trackSocket(guest.accessToken);
    await emitWithAck(hostSocket, "meeting:join", { meetingId });
    await emitWithAck(guestSocket, "meeting:join", { meetingId });

    // Send 8 concurrent messages (4 from each socket) -> zero VersionError collisions
    const chatAcks = await Promise.all([
      ...Array.from({ length: 4 }, (_, i) =>
        emitWithAck(hostSocket, "chat:send", { message: `Host burst ${i}` })
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        emitWithAck(guestSocket, "chat:send", { message: `Guest burst ${i}` })
      ),
    ]);
    assert.ok(chatAcks.every((ack) => ack.ok === true));

    // Rapid 9th message from host hits per-socket 8 messages / 10s rate limit cleanly
    for (let i = 0; i < 4; i += 1) {
      await emitWithAck(hostSocket, "chat:send", { message: `Extra ${i}` });
    }
    const throttledAck = await emitWithAck(hostSocket, "chat:send", { message: "Too fast" });
    assert.equal(throttledAck.ok, false);
    assert.match(throttledAck.error, /too quickly/i);

    await fetch(`${baseUrl}/api/v1/meetings/${meetingId}/end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${host.accessToken}` },
    });

    const endedIceRes = await fetch(`${baseUrl}/api/v1/meetings/${meetingId}/ice-servers`, {
      headers: { Authorization: `Bearer ${guest.accessToken}` },
    });
    assert.equal(endedIceRes.status, 410);
  });
});

describe("Meeting Rate Limiting", () => {
  let server;
  let baseUrl;
  const sentEmails = [];

  before(async () => {
    const app = createApp({
      authLimiters: { register: { limit: 50 }, otp: { limit: 50 } },
      meetingLimiter: { windowMs: 60_000, limit: 2 },
      mailSender: async (mail) => {
        sentEmails.push(mail);
        return { messageId: `rl-${sentEmails.length}` };
      },
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("returns HTTP 429 when meeting creation rate limit is exceeded", async () => {
    await clearMeetingCollections();
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Rate User",
        email: "rl-meeting@example.com",
        password: "Password123",
      }),
    });
    const regJson = await regRes.json();
    const otp = extractOtpFromMail(sentEmails[sentEmails.length - 1]);
    await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rl-meeting@example.com", otp }),
    });

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${regJson.data.accessToken}`,
    };

    const res1 = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "Room One" }),
    });
    const res2 = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "Room Two" }),
    });
    const res3 = await fetch(`${baseUrl}/api/v1/meetings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "Room Three" }),
    });

    assert.equal(res1.status, 201);
    assert.equal(res2.status, 201);
    assert.equal(res3.status, 429);
  });
});
