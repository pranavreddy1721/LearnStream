# LearnStream Media Object Storage, WebRTC TURN & Multi-Instance Scaling Design

## 1. Persistent Object-Storage Architecture (Cloudflare R2 & AWS S3)

### Local Fallback (`MEDIA_STORAGE_PROVIDER=local`)
- In local development and automated integration tests, [`storage.service.js`](../server/src/services/storage.service.js) reads `.mp4` videos and `.vtt` subtitle tracks from `server/assets/` (`videos/` and `subtitles/`).
- Path traversal is blocked by `resolveSafeLocalAssetPath()`.
- Note: On ephemeral hosts such as Render, persistent storage requires external R2/S3 object storage so media survives deploys and instance restarts.

### Production Adapter (`MEDIA_STORAGE_PROVIDER=s3` or `r2`)
[`storage.service.js`](../server/src/services/storage.service.js) integrates `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` behind a unified adapter supporting:
- `uploadObject({ category, assetKey, body, contentType })`
- `objectExists({ category, assetKey })`
- `deleteObject({ category, assetKey })`
- `resolveMediaDelivery({ category, assetKey, contentDisposition, expiresInSeconds })` (presigned `GetObject` URLs)
- `getObjectStream({ category, assetKey, rangeHeader })` (`200 OK` and `206 Partial Content` HTTP byte-range streaming for both streaming playback and controlled downloads)
- `readTextObject({ category, assetKey })` (streaming/reading WebVTT subtitle tracks)

Every video request still checks authentication (`requireStreamAuth` with short-lived lesson-scoped `stream` JWTs or `Bearer` auth), subscription entitlement (`ensureSubscriptionAccess`), plan video-quality cap (`maxQuality`), and atomic daily/monthly quotas (`DownloadQuota`, `MonthlyDownloadQuota`, `DownloadRecord`) before streaming bytes.

### Cloudflare R2 Provisioning Checklist
1. Open Cloudflare Dashboard -> **R2 Object Storage -> Create bucket** (e.g., `learnstream-media`, keep public access disabled).
2. Upload `.mp4` assets under `learnstream-media/videos/<assetKey>` and `.vtt` subtitles under `learnstream-media/subtitles/<assetKey>` (matching `S3_KEY_PREFIX`).
3. Add a bucket **CORS Policy** allowing your frontend origin (`https://learnstream-czv.pages.dev`) for `GET` / `HEAD` with `Range` headers if serving presigned URLs directly.
4. Create an **R2 API Token** with **Object Read & Write** scoped strictly to `learnstream-media`.
5. Configure Render environment variables:
   - `MEDIA_STORAGE_PROVIDER=r2`
   - `S3_BUCKET=learnstream-media`
   - `S3_REGION=auto`
   - `S3_ENDPOINT=https://<YOUR_CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com`
   - `S3_ACCESS_KEY_ID=<R2_ACCESS_KEY_ID>`
   - `S3_SECRET_ACCESS_KEY=<R2_SECRET_ACCESS_KEY>`
   - `S3_KEY_PREFIX=learnstream-media`

---

## 2. WebRTC TURN Server Delivery, ICE Restart & Connectivity

### Why Ephemeral Backend TURN Delivery Was Added
- Public Google STUN servers (`stun:stun.l.google.com:19302`) only traverse standard cone NATs. Behind symmetric NATs, mobile carrier NAT, or corporate firewalls, WebRTC requires a **TURN** relay.
- Exposing long-lived TURN credentials in `VITE_*` build variables leaks secrets to anyone inspecting frontend assets.
- LearnStream now exposes `GET /api/v1/meetings/:meetingId/ice-servers` (protected by `requireAuth`, `requireVerifiedEmail`, and `validateMeetingJoinAccess`):
  - If `TURN_URLS` + `TURN_SECRET` are configured on the backend, it mints short-lived HMAC-SHA1 ephemeral TURN credentials (`username = "<expiryTimestamp>:<userId>"`, `credential = base64(hmac_sha1(TURN_SECRET, username))`).
  - If static TURN credentials are used instead (`TURN_STATIC_USERNAME`, `TURN_STATIC_CREDENTIAL`), it delivers them only to authorized meeting participants after room validation.
  - Otherwise it cleanly returns public STUN servers (`turnConfigured: false`).
- On the client (`client/src/features/meetings/useMeetingCall.js`), peers fetch `/meetings/:meetingId/ice-servers` before opening connections and perform up to 2 bounded `pc.restartIce()` renegotiation attempts on `disconnected` / `failed` states.

### TURN Provider Setup Checklist (Coturn / Cloudflare Calls / Metered)
1. Provision a TURN service (e.g., Metered TURN, Cloudflare Realtime TURN, or self-hosted `coturn` with `use-auth-secret`).
2. Configure backend environment variables on Render:
   - `TURN_URLS=turn:turn.yourdomain.com:3478,turns:turn.yourdomain.com:5349`
   - `TURN_SECRET=<your-turn-static-auth-secret>`
   - `TURN_CREDENTIAL_TTL_SECONDS=3600`
3. Verify `GET /api/v1/meetings/<id>/ice-servers` returns `"turnConfigured": true` with your `turn:`/`turns:` entries, and test two participants on separate networks (e.g. Wi-Fi vs cellular hotspot).

---

## 3. Redis Requirements for Multi-Instance Real-Time Meetings & Rate Limiting

Current in-memory structures assume **one** backend Node.js instance:
1. **Socket.IO Cross-Node Pub/Sub:** Install `@socket.io/redis-adapter` and `redis` (`ioredis` / `node-redis`) so `io.to("meeting:<id>").emit(...)` broadcasts across multiple Render instances.
2. **Distributed Active Room Presence:** Move the per-process `rooms` `Map` in `server/src/sockets/meeting.socket.js` into Redis hashes (`meeting:room:<meetingId>` mapping `socketId -> participant JSON` with TTL heartbeat and atomic `maxParticipants` check).
3. **Shared HTTP Rate Limits & Mutexes:** Configure `rate-limit-redis` inside `server/src/middlewares/rateLimit.middleware.js` and distributed locks if scaling beyond 1 API instance.
