# LearnStream Media Object Storage, WebRTC TURN & Multi-Instance Scaling Design

## 1. Persistent Object-Storage Architecture (Course Media & Downloads)

### Current Implementation & Local Fallback
- All course streaming (`/api/v1/stream/lessons/:lessonId` and subtitles) and controlled downloads (`/api/v1/downloads/:downloadId/file`) read bundled sample `.mp4` and `.vtt` assets from `server/assets/` (`videos/` and `subtitles/`) through [`storage.service.js`](../server/src/services/storage.service.js).
- Path traversal is blocked by strict filename/path checks in `resolveSafeLocalAssetPath()`, and local mode remains active whenever `MEDIA_STORAGE_PROVIDER=local` (the default).

### Target Persistent Object Storage (`MEDIA_STORAGE_PROVIDER=s3`)
When deploying with real uploaded video catalogs on ephemeral hosts (e.g., Render):
1. Store MP4 variants (`360p`, `720p`, `1080p`) and `.vtt` subtitle tracks in a **private** AWS S3 or Cloudflare R2 bucket (`S3_BUCKET`, `S3_REGION`, optional `S3_ENDPOINT`, `S3_KEY_PREFIX`). Never make the bucket public.
2. Backend keeps authorization, subscription tier checks (`ensureSubscriptionAccess`), and atomic daily download quota (`DownloadQuota` + `DownloadRecord`) inside Express **before** minting short-lived URLs:
   - Streaming: mint a short-lived signed `GetObject` URL (e.g., 5 minutes, `ResponseContentDisposition: inline`) after checking `requireAuth`, `requireVerifiedEmail`, and `ensureSubscriptionAccess`.
   - Controlled Downloads: claim atomic quota and `DownloadRecord` first, verify the single-purpose `download` JWT (`tokenVersion` checked), and mint a short-lived signed `GetObject` URL with `ResponseContentDisposition: attachment; filename="learnstream-....mp4"`.
3. Add `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` only when connecting live S3/R2 credentials and pass the signer into `createMediaStorageService({ s3Signer })`, keeping `MEDIA_STORAGE_PROVIDER=local` fallback intact for local development and tests.

---

## 2. WebRTC TURN Server Configuration & Connectivity

### Why STUN Alone Is Not Enough
- `client/src/features/meetings/webrtcConfig.js` defaults to public Google STUN servers (`stun:stun.l.google.com:19302`), which discover public reflexive IP/port mappings under cone NATs.
- Behind **symmetric NATs**, cellular carrier-grade NAT, or strict corporate/university firewalls, direct peer-to-peer UDP fails unless a **TURN** relay server is provided.

### Production Configuration
Set `VITE_WEBRTC_ICE_SERVERS` on Vercel/frontend hosting:

```json
[
  { "urls": "stun:stun.l.google.com:19302" },
  {
    "urls": "turn:turn.yourdomain.com:3478",
    "username": "ephemeral-or-service-username",
    "credential": "turn-password"
  },
  {
    "urls": "turns:turn.yourdomain.com:5349",
    "username": "ephemeral-or-service-username",
    "credential": "turn-password"
  }
]
```

> Never embed permanent TURN admin API tokens in client env vars—for production beyond basic static test TURN credentials, add a backend `/api/v1/meetings/ice-servers` endpoint issuing time-limited HMAC TURN REST credentials.

### Connectivity Verification Scope
- Verified locally: Socket.IO authenticated signaling (`webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`), room lock/kick/mute/cohost moderation (`meetings.integration.test.js`), and client `getIceServersConfig()` TURN JSON parsing (`client/tests/recoveryAndWebrtc.test.js`).
- Requires live deployment testing: End-to-end audio/video relay between two distinct external networks once a TURN server (e.g., `coturn`, Metered, or Cloudflare Calls) is provisioned.

---

## 3. Redis Requirements for Multi-Instance Real-Time Meetings & Rate Limiting

Current in-memory structures assume **one** backend Node.js instance:
1. **Socket.IO Cross-Node Pub/Sub:** Install `@socket.io/redis-adapter` and `redis` (`ioredis` / `node-redis`) so `io.to("meeting:<id>").emit(...)` broadcasts across all API containers.
2. **Distributed Active Room Presence:** Move the per-process `rooms` `Map` in `server/src/sockets/meeting.socket.js` into Redis hashes (`meeting:room:<meetingId>` mapping `socketId -> participant JSON` with TTL heartbeat refresh and atomic Lua/pipeline `maxParticipants` check).
3. **Shared HTTP Rate Limits:** Configure `rate-limit-redis` inside `server/src/middlewares/rateLimit.middleware.js` so auth/OTP/password-reset/download `express-rate-limit` counters are shared rather than split per replica.
