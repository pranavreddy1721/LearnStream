import { useCallback, useEffect, useRef, useState } from "react";
import { io as createSocketClient } from "socket.io-client";
import { getAccessToken, getSocketServerUrl, refreshAccessToken } from "@/services/api";
import { fetchMeetingIceServers } from "./meetings.api";
import { getIceServersConfig, mapMediaError } from "./webrtcConfig";

function stopStreamTracks(stream) {
  if (!stream) {
    return;
  }
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function useMeetingCall({ meetingId, initialMeeting }) {
  const [meeting, setMeeting] = useState(initialMeeting || null);
  const [participants, setParticipants] = useState([]);
  const [selfSocketId, setSelfSocketId] = useState(null);
  const [chatMessages, setChatMessages] = useState(initialMeeting?.chatMessages || []);
  const [connectionStatus, setConnectionStatus] = useState("prejoin");
  const [errorMessage, setErrorMessage] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [mediaNotice, setMediaNotice] = useState("");

  const [localPreviewStream, setLocalPreviewStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");

  const [isAudioMuted, setIsAudioMuted] = useState(true);
  const [isVideoOff, setIsVideoOff] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [effectivePermissions, setEffectivePermissions] = useState(
    initialMeeting?.effectivePermissions || {
      canAudio: true,
      canVideo: true,
      canScreenShare: true,
      canChat: true,
    }
  );
  const [myRole, setMyRole] = useState(initialMeeting?.myRole || "participant");

  const socketRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());
  const makingOfferRef = useRef(new Map());
  const ignoreOfferRef = useRef(new Map());
  const iceServersRef = useRef(getIceServersConfig());
  const iceRestartAttemptsRef = useRef(new Map());

  const localMediaStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const selfSocketIdRef = useRef(null);
  const joinedIntentRef = useRef(false);
  const isAudioMutedRef = useRef(true);
  const isVideoOffRef = useRef(true);
  const isScreenSharingRef = useRef(false);

  const syncLocalPreview = useCallback(() => {
    const screenVideo = screenStreamRef.current?.getVideoTracks()?.[0] || null;
    const cameraVideo = localMediaStreamRef.current?.getVideoTracks()?.[0] || null;
    const activeVideo = screenVideo || cameraVideo;

    if (!activeVideo) {
      setLocalPreviewStream(null);
      return;
    }

    setLocalPreviewStream(new MediaStream([activeVideo]));
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((device) => device.kind === "videoinput");
      setCameras(videoInputs);
      if (videoInputs.length > 0 && !selectedCameraId) {
        setSelectedCameraId(videoInputs[0].deviceId);
      }
    } catch {
      // Device enumeration is optional when permissions are blocked
    }
  }, [selectedCameraId]);

  const closePeerConnection = useCallback((remoteSocketId) => {
    const pc = peerConnectionsRef.current.get(remoteSocketId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peerConnectionsRef.current.delete(remoteSocketId);
    }
    pendingCandidatesRef.current.delete(remoteSocketId);
    makingOfferRef.current.delete(remoteSocketId);
    ignoreOfferRef.current.delete(remoteSocketId);
    iceRestartAttemptsRef.current.delete(remoteSocketId);

    setRemoteStreams((prev) => {
      if (!prev[remoteSocketId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[remoteSocketId];
      return next;
    });
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const remoteSocketId of Array.from(peerConnectionsRef.current.keys())) {
      closePeerConnection(remoteSocketId);
    }
  }, [closePeerConnection]);

  const emitAck = useCallback((eventName, payload = {}) => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        resolve({ ok: false, error: "Not connected to meeting server" });
        return;
      }
      socket.emit(eventName, payload, (response) => {
        resolve(response || { ok: false, error: "No response from server" });
      });
    });
  }, []);

  const sendOfferToPeer = useCallback(async (remoteSocketId, pc, offerOptions = {}) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !pc) {
      return;
    }

    try {
      makingOfferRef.current.set(remoteSocketId, true);
      const offer = await pc.createOffer(offerOptions);
      if (pc.signalingState !== "stable") {
        return;
      }
      await pc.setLocalDescription(offer);
      socket.emit("webrtc:offer", {
        targetSocketId: remoteSocketId,
        offer: pc.localDescription,
      });
    } catch {
      // Renegotiation errors can recover cleanly when tracks stabilize
    } finally {
      makingOfferRef.current.set(remoteSocketId, false);
    }
  }, []);

  const ensurePeerConnection = useCallback(
    (remoteSocketId) => {
      const existing = peerConnectionsRef.current.get(remoteSocketId);
      if (existing) {
        return existing;
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current || getIceServersConfig(),
      });
      peerConnectionsRef.current.set(remoteSocketId, pc);
      pendingCandidatesRef.current.set(remoteSocketId, []);

      const audioTrack = localMediaStreamRef.current?.getAudioTracks()?.[0] || null;
      const screenTrack = screenStreamRef.current?.getVideoTracks()?.[0] || null;
      const cameraTrack = localMediaStreamRef.current?.getVideoTracks()?.[0] || null;
      const outgoingVideoTrack = screenTrack || cameraTrack;

      if (audioTrack) {
        pc.addTrack(audioTrack, localMediaStreamRef.current);
      } else {
        pc.addTransceiver("audio", { direction: "recvonly" });
      }

      if (outgoingVideoTrack) {
        const videoOwnerStream = screenTrack ? screenStreamRef.current : localMediaStreamRef.current;
        pc.addTrack(outgoingVideoTrack, videoOwnerStream);
      } else {
        pc.addTransceiver("video", { direction: "recvonly" });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current?.connected) {
          socketRef.current.emit("webrtc:ice-candidate", {
            targetSocketId: remoteSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const incomingTrack = event.track;
        setRemoteStreams((prev) => {
          const current = prev[remoteSocketId];
          const updated = current ? new MediaStream(current.getTracks()) : new MediaStream();
          const alreadyExists = updated.getTracks().some((track) => track.id === incomingTrack.id);
          if (!alreadyExists) {
            for (const oldTrack of updated
              .getTracks()
              .filter((track) => track.kind === incomingTrack.kind)) {
              updated.removeTrack(oldTrack);
            }
            updated.addTrack(incomingTrack);
          }
          return {
            ...prev,
            [remoteSocketId]: updated,
          };
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          iceRestartAttemptsRef.current.set(remoteSocketId, 0);
          return;
        }

        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          const attempts = iceRestartAttemptsRef.current.get(remoteSocketId) || 0;
          if (attempts < 2 && socketRef.current?.connected) {
            iceRestartAttemptsRef.current.set(remoteSocketId, attempts + 1);
            if (typeof pc.restartIce === "function") {
              pc.restartIce();
            }
            sendOfferToPeer(remoteSocketId, pc, { iceRestart: true });
            return;
          }

          if (pc.connectionState === "failed") {
            setNoticeMessage(
              "A peer WebRTC connection could not be established across this network (TURN relay may be required)."
            );
          }
        }
      };

      return pc;
    },
    [sendOfferToPeer]
  );

  const replaceOutgoingTrack = useCallback(
    async (kind, nextTrack) => {
      for (const [remoteSocketId, pc] of peerConnectionsRef.current.entries()) {
        const transceiver = pc
          .getTransceivers()
          .find(
            (item) =>
              item.sender?.track?.kind === kind || item.receiver?.track?.kind === kind
          );

        if (transceiver?.sender) {
          const previousDirection = transceiver.direction;
          const desiredDirection = nextTrack ? "sendrecv" : "recvonly";
          await transceiver.sender.replaceTrack(nextTrack || null);

          if (previousDirection !== desiredDirection) {
            transceiver.direction = desiredDirection;
            await sendOfferToPeer(remoteSocketId, pc);
          }
        } else if (nextTrack) {
          const stream =
            kind === "video" && isScreenSharingRef.current
              ? screenStreamRef.current
              : localMediaStreamRef.current;
          if (stream) {
            pc.addTrack(nextTrack, stream);
            await sendOfferToPeer(remoteSocketId, pc);
          }
        }
      }
    },
    [sendOfferToPeer]
  );

  const initializeLocalMedia = useCallback(async () => {
    setMediaNotice("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice("This browser environment does not expose camera/microphone APIs. Joining in listen/view mode.");
      isAudioMutedRef.current = true;
      isVideoOffRef.current = true;
      setIsAudioMuted(true);
      setIsVideoOff(true);
      return null;
    }

    stopStreamTracks(localMediaStreamRef.current);
    localMediaStreamRef.current = null;

    let acquiredStream;
    let fallbackNote = "";

    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    } catch (primaryError) {
      fallbackNote = mapMediaError(primaryError);
      try {
        acquiredStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        fallbackNote = "Camera unavailable — microphone enabled only.";
      } catch {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
          fallbackNote = "Microphone unavailable — camera enabled only.";
        } catch {
          acquiredStream = null;
        }
      }
    }

    localMediaStreamRef.current = acquiredStream;
    const hasAudio = Boolean(acquiredStream?.getAudioTracks()?.length);
    const hasVideo = Boolean(acquiredStream?.getVideoTracks()?.length);

    isAudioMutedRef.current = !hasAudio;
    isVideoOffRef.current = !hasVideo;
    setIsAudioMuted(!hasAudio);
    setIsVideoOff(!hasVideo);
    setMediaNotice(fallbackNote);
    syncLocalPreview();

    if (hasVideo) {
      const trackSettings = acquiredStream.getVideoTracks()[0]?.getSettings?.();
      if (trackSettings?.deviceId) {
        setSelectedCameraId(trackSettings.deviceId);
      }
    }
    await refreshDevices();

    return acquiredStream;
  }, [refreshDevices, syncLocalPreview]);

  useEffect(() => {
    if (!navigator.mediaDevices?.addEventListener) {
      return undefined;
    }
    navigator.mediaDevices.addEventListener("devicechange", refreshDevices);
    return () => {
      navigator.mediaDevices.removeEventListener("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  const stopAllLocalMedia = useCallback(() => {
    stopStreamTracks(screenStreamRef.current);
    screenStreamRef.current = null;
    stopStreamTracks(localMediaStreamRef.current);
    localMediaStreamRef.current = null;
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);
    setLocalPreviewStream(null);
  }, []);

  const teardownCall = useCallback(() => {
    joinedIntentRef.current = false;
    closeAllPeers();
    stopAllLocalMedia();
    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    selfSocketIdRef.current = null;
    setSelfSocketId(null);
  }, [closeAllPeers, stopAllLocalMedia]);

  useEffect(() => {
    return () => {
      teardownCall();
    };
  }, [teardownCall]);

  const handleRoomState = useCallback(
    async (payload) => {
      const nextSelfId = payload.selfSocketId;
      selfSocketIdRef.current = nextSelfId;
      setSelfSocketId(nextSelfId);
      setMeeting(payload.meeting);
      setParticipants(payload.participants || []);
      setChatMessages(payload.meeting?.chatMessages || []);

      const selfParticipant = payload.selfParticipant;
      if (selfParticipant) {
        setMyRole(selfParticipant.role);
        setEffectivePermissions(selfParticipant.effectivePermissions);
        isAudioMutedRef.current = selfParticipant.isAudioMuted;
        isVideoOffRef.current = selfParticipant.isVideoOff;
        setIsAudioMuted(selfParticipant.isAudioMuted);
        setIsVideoOff(selfParticipant.isVideoOff);
        setIsHandRaised(selfParticipant.isHandRaised);

        for (const track of localMediaStreamRef.current?.getAudioTracks() || []) {
          track.enabled = !selfParticipant.isAudioMuted;
        }
        for (const track of localMediaStreamRef.current?.getVideoTracks() || []) {
          track.enabled = !selfParticipant.isVideoOff;
        }
      }

      for (const peer of payload.peers || []) {
        if (peer.socketId === nextSelfId) {
          continue;
        }
        const pc = ensurePeerConnection(peer.socketId);
        if (nextSelfId.localeCompare(peer.socketId) < 0) {
          await sendOfferToPeer(peer.socketId, pc);
        }
      }
    },
    [ensurePeerConnection, sendOfferToPeer]
  );

  const joinRoom = useCallback(async () => {
    setErrorMessage("");
    setNoticeMessage("");
    setConnectionStatus("connecting");
    joinedIntentRef.current = true;

    try {
      const icePayload = await fetchMeetingIceServers(meetingId);
      if (Array.isArray(icePayload?.data?.iceServers) && icePayload.data.iceServers.length > 0) {
        iceServersRef.current = icePayload.data.iceServers;
      }
    } catch {
      iceServersRef.current = getIceServersConfig();
    }

    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    const socket = createSocketClient(getSocketServerUrl(), {
      withCredentials: true,
      auth: (cb) => cb({ token: getAccessToken() }),
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1200,
    });
    socketRef.current = socket;

    let refreshedOnce = false;

    const performJoinEmit = () => {
      socket.emit(
        "meeting:join",
        {
          meetingId,
          initialMedia: {
            isAudioMuted: isAudioMutedRef.current,
            isVideoOff: isVideoOffRef.current,
          },
        },
        async (response) => {
          if (!response?.ok) {
            setConnectionStatus("disconnected");
            setErrorMessage(response?.error || "Could not join meeting");
            joinedIntentRef.current = false;
            return;
          }
          setConnectionStatus("connected");
          await handleRoomState(response);
        }
      );
    };

    socket.on("connect", () => {
      refreshedOnce = false;
      if (joinedIntentRef.current) {
        performJoinEmit();
      }
    });

    socket.on("connect_error", async (err) => {
      if (
        !refreshedOnce &&
        /expired|invalid|authentication/i.test(err?.message || "")
      ) {
        refreshedOnce = true;
        try {
          await refreshAccessToken();
          socket.connect();
          return;
        } catch {
          // Fall through to disconnected error
        }
      }
      setConnectionStatus("disconnected");
      setErrorMessage(err?.message || "Unable to connect to meeting server");
    });

    socket.io.on("reconnect_attempt", () => {
      if (joinedIntentRef.current) {
        setConnectionStatus("reconnecting");
        setNoticeMessage("Connection lost. Attempting to reconnect...");
      }
    });

    socket.io.on("reconnect_failed", () => {
      setConnectionStatus("disconnected");
      setErrorMessage("Disconnected from meeting server. Check your connection and try rejoining.");
    });

    socket.on("disconnect", (reason) => {
      closeAllPeers();
      if (joinedIntentRef.current && reason !== "io client disconnect") {
        setConnectionStatus("reconnecting");
      }
    });

    socket.on("participant:joined", async ({ participant }) => {
      setParticipants((prev) => {
        const filtered = prev.filter((item) => item.socketId !== participant.socketId);
        return [...filtered, participant];
      });

      const currentSelfId = selfSocketIdRef.current;
      if (currentSelfId && participant.socketId !== currentSelfId) {
        const pc = ensurePeerConnection(participant.socketId);
        if (currentSelfId.localeCompare(participant.socketId) < 0) {
          await sendOfferToPeer(participant.socketId, pc);
        }
      }
    });

    socket.on("participant:left", ({ socketId }) => {
      closePeerConnection(socketId);
      setParticipants((prev) => prev.filter((item) => item.socketId !== socketId));
    });

    socket.on("room:participants", ({ participants: updatedList }) => {
      setParticipants(updatedList || []);
    });

    socket.on("meeting:updated", ({ meeting: updatedMeeting }) => {
      setMeeting((prev) => ({ ...(prev || {}), ...updatedMeeting }));
    });

    socket.on("participant:media-updated", (update) => {
      setParticipants((prev) =>
        prev.map((item) =>
          item.socketId === update.socketId
            ? {
                ...item,
                isAudioMuted: update.isAudioMuted,
                isVideoOff: update.isVideoOff,
                isScreenSharing: update.isScreenSharing,
              }
            : item
        )
      );
    });

    socket.on("participant:hand-updated", ({ socketId, isHandRaised: raised }) => {
      setParticipants((prev) =>
        prev.map((item) =>
          item.socketId === socketId ? { ...item, isHandRaised: raised } : item
        )
      );
    });

    socket.on("chat:message", ({ message }) => {
      setChatMessages((prev) => {
        if (prev.some((item) => item.id === message.id)) {
          return prev;
        }
        return [...prev, message];
      });
    });

    socket.on("meeting:muted-by-host", ({ byUserName }) => {
      for (const track of localMediaStreamRef.current?.getAudioTracks() || []) {
        track.enabled = false;
      }
      isAudioMutedRef.current = true;
      setIsAudioMuted(true);
      setNoticeMessage(`You were muted by ${byUserName || "a moderator"}.`);
    });

    socket.on("meeting:permissions-updated", ({ role, effectivePermissions: nextPerms }) => {
      setMyRole(role);
      setEffectivePermissions(nextPerms);

      if (!nextPerms.canAudio) {
        for (const track of localMediaStreamRef.current?.getAudioTracks() || []) {
          track.enabled = false;
        }
        isAudioMutedRef.current = true;
        setIsAudioMuted(true);
      }

      if (!nextPerms.canVideo) {
        for (const track of localMediaStreamRef.current?.getVideoTracks() || []) {
          track.enabled = false;
        }
        isVideoOffRef.current = true;
        setIsVideoOff(true);
      }

      if (!nextPerms.canScreenShare && isScreenSharingRef.current) {
        stopStreamTracks(screenStreamRef.current);
        screenStreamRef.current = null;
        isScreenSharingRef.current = false;
        setIsScreenSharing(false);
        const fallbackCam = localMediaStreamRef.current?.getVideoTracks()?.[0] || null;
        replaceOutgoingTrack("video", isVideoOffRef.current ? null : fallbackCam).catch(() => {});
        syncLocalPreview();
      }
    });

    socket.on("meeting:removed", ({ message }) => {
      joinedIntentRef.current = false;
      closeAllPeers();
      stopAllLocalMedia();
      setConnectionStatus("removed");
      setErrorMessage(message || "You were removed from this meeting.");
    });

    socket.on("meeting:ended", ({ message }) => {
      joinedIntentRef.current = false;
      closeAllPeers();
      stopAllLocalMedia();
      setConnectionStatus("ended");
      setErrorMessage(message || "The host ended this meeting.");
    });

    socket.on("webrtc:offer", async ({ fromSocketId, offer }) => {
      const pc = ensurePeerConnection(fromSocketId);
      const currentSelfId = selfSocketIdRef.current || "";
      const isPolite = currentSelfId.localeCompare(fromSocketId) > 0;
      const offerCollision =
        makingOfferRef.current.get(fromSocketId) || pc.signalingState !== "stable";

      const shouldIgnore = !isPolite && offerCollision;
      ignoreOfferRef.current.set(fromSocketId, shouldIgnore);
      if (shouldIgnore) {
        return;
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const queued = pendingCandidatesRef.current.get(fromSocketId) || [];
        while (queued.length > 0) {
          const candidate = queued.shift();
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("webrtc:answer", {
          targetSocketId: fromSocketId,
          answer: pc.localDescription,
        });
      } catch {
        // Ignore transient SDP negotiation glitches
      }
    });

    socket.on("webrtc:answer", async ({ fromSocketId, answer }) => {
      const pc = peerConnectionsRef.current.get(fromSocketId);
      if (!pc) {
        return;
      }
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        const queued = pendingCandidatesRef.current.get(fromSocketId) || [];
        while (queued.length > 0) {
          const candidate = queued.shift();
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch {
        // Ignore stale answer if state reset
      }
    });

    socket.on("webrtc:ice-candidate", async ({ fromSocketId, candidate }) => {
      const pc = ensurePeerConnection(fromSocketId);
      if (!candidate) {
        return;
      }
      if (pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          if (!ignoreOfferRef.current.get(fromSocketId)) {
            // Candidate rejected safely
          }
        }
      } else {
        const queued = pendingCandidatesRef.current.get(fromSocketId) || [];
        queued.push(candidate);
        pendingCandidatesRef.current.set(fromSocketId, queued);
      }
    });
  }, [
    closeAllPeers,
    closePeerConnection,
    ensurePeerConnection,
    handleRoomState,
    meetingId,
    replaceOutgoingTrack,
    sendOfferToPeer,
    stopAllLocalMedia,
    syncLocalPreview,
  ]);

  const toggleAudio = useCallback(async () => {
    setErrorMessage("");
    if (!effectivePermissions.canAudio) {
      setErrorMessage("Your microphone permission has been disabled by the host.");
      return;
    }

    const wantUnmute = isAudioMutedRef.current;

    if (wantUnmute && !localMediaStreamRef.current?.getAudioTracks()?.length) {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
        const track = audioOnly.getAudioTracks()[0];
        if (track) {
          if (!localMediaStreamRef.current) {
            localMediaStreamRef.current = new MediaStream();
          }
          localMediaStreamRef.current.addTrack(track);
          await replaceOutgoingTrack("audio", track);
        }
      } catch (err) {
        setErrorMessage(mapMediaError(err));
        return;
      }
    } else {
      for (const track of localMediaStreamRef.current?.getAudioTracks() || []) {
        track.enabled = wantUnmute;
      }
    }

    const nextMuted = !wantUnmute;
    isAudioMutedRef.current = nextMuted;
    setIsAudioMuted(nextMuted);

    if (connectionStatus === "connected") {
      const ack = await emitAck("media:state", { isAudioMuted: nextMuted });
      if (!ack.ok) {
        isAudioMutedRef.current = !nextMuted;
        setIsAudioMuted(!nextMuted);
        setErrorMessage(ack.error || "Unable to update microphone state");
      }
    }
  }, [connectionStatus, effectivePermissions.canAudio, emitAck, replaceOutgoingTrack]);

  const toggleVideo = useCallback(async () => {
    setErrorMessage("");
    if (!effectivePermissions.canVideo) {
      setErrorMessage("Your camera permission has been disabled by the host.");
      return;
    }

    const wantEnable = isVideoOffRef.current;

    if (wantEnable && !localMediaStreamRef.current?.getVideoTracks()?.length) {
      try {
        const videoConstraint = selectedCameraId
          ? { deviceId: { exact: selectedCameraId } }
          : true;
        const videoStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint });
        const track = videoStream.getVideoTracks()[0];
        if (track) {
          if (!localMediaStreamRef.current) {
            localMediaStreamRef.current = new MediaStream();
          }
          localMediaStreamRef.current.addTrack(track);
          if (!isScreenSharingRef.current) {
            await replaceOutgoingTrack("video", track);
          }
          await refreshDevices();
        }
      } catch (err) {
        setErrorMessage(mapMediaError(err));
        return;
      }
    } else {
      for (const track of localMediaStreamRef.current?.getVideoTracks() || []) {
        track.enabled = wantEnable;
      }
      if (!isScreenSharingRef.current) {
        const activeCamTrack = wantEnable
          ? localMediaStreamRef.current?.getVideoTracks()?.[0] || null
          : null;
        await replaceOutgoingTrack("video", activeCamTrack);
      }
    }

    const nextOff = !wantEnable;
    isVideoOffRef.current = nextOff;
    setIsVideoOff(nextOff);
    syncLocalPreview();

    if (connectionStatus === "connected") {
      const ack = await emitAck("media:state", { isVideoOff: nextOff });
      if (!ack.ok) {
        isVideoOffRef.current = !nextOff;
        setIsVideoOff(!nextOff);
        setErrorMessage(ack.error || "Unable to update camera state");
      }
    }
  }, [
    connectionStatus,
    effectivePermissions.canVideo,
    emitAck,
    refreshDevices,
    replaceOutgoingTrack,
    selectedCameraId,
    syncLocalPreview,
  ]);

  const switchCamera = useCallback(
    async (deviceId) => {
      if (!deviceId || !navigator.mediaDevices?.getUserMedia) {
        return;
      }
      setErrorMessage("");

      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId } },
        });
        const newTrack = nextStream.getVideoTracks()[0];
        if (!newTrack) {
          return;
        }

        if (!localMediaStreamRef.current) {
          localMediaStreamRef.current = new MediaStream();
        }

        for (const oldTrack of localMediaStreamRef.current.getVideoTracks()) {
          localMediaStreamRef.current.removeTrack(oldTrack);
          oldTrack.stop();
        }

        newTrack.enabled = !isVideoOffRef.current;
        localMediaStreamRef.current.addTrack(newTrack);
        setSelectedCameraId(deviceId);

        if (!isScreenSharingRef.current && !isVideoOffRef.current) {
          await replaceOutgoingTrack("video", newTrack);
        }
        syncLocalPreview();
      } catch (err) {
        setErrorMessage(mapMediaError(err));
      }
    },
    [replaceOutgoingTrack, syncLocalPreview]
  );

  const stopScreenShare = useCallback(async () => {
    if (!screenStreamRef.current && !isScreenSharingRef.current) {
      return;
    }

    stopStreamTracks(screenStreamRef.current);
    screenStreamRef.current = null;
    isScreenSharingRef.current = false;
    setIsScreenSharing(false);

    const cameraTrack =
      !isVideoOffRef.current && localMediaStreamRef.current?.getVideoTracks()?.[0]
        ? localMediaStreamRef.current.getVideoTracks()[0]
        : null;
    await replaceOutgoingTrack("video", cameraTrack);
    syncLocalPreview();

    if (connectionStatus === "connected") {
      await emitAck("media:state", { isScreenSharing: false });
    }
  }, [connectionStatus, emitAck, replaceOutgoingTrack, syncLocalPreview]);

  const toggleScreenShare = useCallback(async () => {
    setErrorMessage("");
    if (isScreenSharingRef.current) {
      await stopScreenShare();
      return;
    }

    if (!effectivePermissions.canScreenShare) {
      setErrorMessage("Screen sharing is disabled by the host.");
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErrorMessage("Screen sharing is not supported in this browser.");
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        stopStreamTracks(displayStream);
        return;
      }

      screenStreamRef.current = displayStream;
      isScreenSharingRef.current = true;
      setIsScreenSharing(true);

      screenTrack.onended = () => {
        stopScreenShare().catch(() => {});
      };

      await replaceOutgoingTrack("video", screenTrack);
      syncLocalPreview();

      const ack = await emitAck("media:state", { isScreenSharing: true });
      if (!ack.ok) {
        await stopScreenShare();
        setErrorMessage(ack.error || "Screen sharing was rejected by the server");
      }
    } catch (err) {
      if (err?.name === "NotAllowedError") {
        setNoticeMessage("Screen share was cancelled or permission was denied.");
      } else {
        setErrorMessage(err?.message || "Could not start screen sharing.");
      }
    }
  }, [
    effectivePermissions.canScreenShare,
    emitAck,
    replaceOutgoingTrack,
    stopScreenShare,
    syncLocalPreview,
  ]);

  const toggleHandRaise = useCallback(async () => {
    const nextRaised = !isHandRaised;
    setIsHandRaised(nextRaised);
    const ack = await emitAck("hand:toggle", { isHandRaised: nextRaised });
    if (!ack.ok) {
      setIsHandRaised(!nextRaised);
      setErrorMessage(ack.error || "Unable to update raised hand state");
    }
  }, [emitAck, isHandRaised]);

  const sendChatMessage = useCallback(
    async (text) => {
      const ack = await emitAck("chat:send", { message: text });
      if (!ack.ok) {
        setErrorMessage(ack.error || "Unable to send message");
        return false;
      }
      return true;
    },
    [emitAck]
  );

  const leaveMeeting = useCallback(async () => {
    if (socketRef.current?.connected) {
      await emitAck("meeting:leave");
    }
    teardownCall();
    setConnectionStatus("disconnected");
  }, [emitAck, teardownCall]);

  return {
    meeting,
    participants,
    selfSocketId,
    chatMessages,
    connectionStatus,
    errorMessage,
    setErrorMessage,
    noticeMessage,
    setNoticeMessage,
    mediaNotice,
    localPreviewStream,
    remoteStreams,
    cameras,
    selectedCameraId,
    isAudioMuted,
    isVideoOff,
    isScreenSharing,
    isHandRaised,
    effectivePermissions,
    myRole,
    initializeLocalMedia,
    joinRoom,
    leaveMeeting,
    teardownCall,
    toggleAudio,
    toggleVideo,
    switchCamera,
    toggleScreenShare,
    toggleHandRaise,
    sendChatMessage,
    muteParticipant: (targetUserId) => emitAck("host:mute-participant", { targetUserId }),
    muteAllParticipants: () => emitAck("host:mute-all"),
    removeParticipant: (targetUserId) => emitAck("host:remove-participant", { targetUserId }),
    toggleMeetingLock: (isLocked) => emitAck("host:toggle-lock", { isLocked }),
    assignCoHost: (targetUserId, isCoHost) =>
      emitAck("host:assign-cohost", { targetUserId, isCoHost }),
    updateMeetingPermissions: (payload) => emitAck("host:update-permissions", payload),
    endMeetingForAll: () => emitAck("host:end-meeting"),
  };
}
