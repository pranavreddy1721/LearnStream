# LearnStream Deployment Guide (Staging & Production Architecture)

This guide covers deploying LearnStream with:
- **Frontend:** Vercel (or Cloudflare Pages) from `client/`
- **Backend & Socket.IO:** Render (Node.js Web Service) from `server/`
- **Database:** MongoDB Atlas (`mongodb+srv://...`)
- **Email Delivery:** Brevo (`MAIL_TRANSPORT=brevo`) or Resend (`MAIL_TRANSPORT=resend`) HTTPS API (recommended on Render Free), or SMTP (`MAIL_TRANSPORT=smtp` for local dev / hosts allowing outbound SMTP)
- **Payments:** Razorpay **Test Mode** (`rzp_test_*`)

---

## 1. Backend Deployment (Render / Node.js Host)

1. **Service Root Directory:** `server`
2. **Build Command:** `npm install`
3. **Start Command:** `npm start`
4. **Health Check Path:** `/api/v1/health` (returns HTTP `200` when MongoDB is connected, `503` if degraded)

### Required Backend Environment Variables

| Variable | Description | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode | `production` |
| `PORT` | HTTP listening port | Provided by host (`10000` on Render) |
| `MONGO_URI` | MongoDB Atlas SRV connection string | `mongodb+srv://...` |
| `CLIENT_URL` | Primary deployed frontend origin (`https://` in production) | `https://learnstream-czv.pages.dev` |
| `CORS_ORIGINS` | Optional comma-separated extra allowed origins | `https://staging.learnstream.pages.dev` |
| `TRUST_PROXY` | Reverse proxy hops (`1` behind Render/Cloudflare, `0` locally) | `1` (auto-defaults to `1` in `production`) |
| `COOKIE_SAME_SITE` | Auth cookie policy (`none` required for cross-domain HTTPS -> Render) | `none` (auto-defaults to `none` when `NODE_ENV=production` & `https://` `CLIENT_URL`) |
| `GEO_HEADER_PROVIDER` | Trusted CDN proxy geo header source (`none`, `cloudflare`, `vercel`) | `none` (set `cloudflare` only when traffic strictly arrives via Cloudflare) |
| `JWT_ACCESS_SECRET` | Random secret (`>= 32` chars, distinct from refresh secret) | Set securely in Render dashboard |
| `JWT_REFRESH_SECRET` | Random secret (`>= 32` chars, distinct from access secret) | Set securely in Render dashboard |
| `JWT_ACCESS_EXPIRES_IN` | Access token lifetime | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token lifetime | `7d` |
| `STREAM_TOKEN_EXPIRES_IN` | Short-lived lesson/subtitle stream JWT lifetime | `10m` |
| `BCRYPT_SALT_ROUNDS` | Password hash cost (`10`–`14`) | `12` |
| `MAIL_TRANSPORT` | `"brevo"` / `"resend"` (HTTPS APIs, recommended on Render Free), `"smtp"` (local/SMTP hosts), or `"json"` (dev only) | `brevo` or `resend` |
| `BREVO_API_KEY` | Required when `MAIL_TRANSPORT=brevo` | Set in Render dashboard |
| `BREVO_FROM_EMAIL` | Verified sender in your Brevo account (`email` or `Name <email>`), required when `MAIL_TRANSPORT=brevo` | `LearnStream <verified@yourdomain.com>` |
| `RESEND_API_KEY` | Required when `MAIL_TRANSPORT=resend` | Set in Render dashboard |
| `RESEND_FROM_EMAIL` | Verified Resend sender (`email` or `Name <email>`), required when `MAIL_TRANSPORT=resend` | `LearnStream <no-reply@yourdomain.com>` |
| `SMTP_HOST` | SMTP server host (required when `MAIL_TRANSPORT=smtp`) | `smtp.gmail.com` |
| `SMTP_PORT` | SMTP port (`587` STARTTLS or `465` TLS) | `587` |
| `SMTP_SECURE` | `true` for port `465`, `false` for `587` | `false` |
| `SMTP_USER` | SMTP account email (required when `MAIL_TRANSPORT=smtp`) | Set in Render dashboard |
| `SMTP_PASS` | 16-char Gmail App Password or SMTP secret (required when `MAIL_TRANSPORT=smtp`) | Set in Render dashboard |
| `SMTP_FROM` | SMTP sender display name and address | `LearnStream <no-reply@yourdomain.com>` |
| `RAZORPAY_KEY_ID` | Razorpay **Test Mode** Key ID (`rzp_test_*` enforced by validator) | `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | Razorpay Test Mode secret | Set in Render dashboard |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook secret from Razorpay Dashboard -> Webhooks | Set in Render dashboard |
| `MEDIA_STORAGE_PROVIDER` | `"local"` (`server/assets/` fallback), `"s3"`, or `"r2"` | `r2` in production once bucket is populated |
| `S3_BUCKET` / `S3_REGION` | Required when `MEDIA_STORAGE_PROVIDER=s3` or `r2` (`auto` for R2) | `learnstream-media` / `auto` |
| `S3_ENDPOINT` / `S3_KEY_PREFIX` | Custom R2 S3-compatible endpoint (`https://<accountid>.r2.cloudflarestorage.com`) and object prefix | Required for R2 |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | S3/R2 API Token credentials (required when `s3` or `r2`) | Set securely in Render dashboard |
| `S3_FORCE_PATH_STYLE` | Set `true` for R2/MinIO path-style endpoints if needed | `false` |
| `S3_SIGNED_URL_EXPIRES_SECONDS` | Presigned URL expiration window (`30`–`3600`) | `300` |
| `TURN_URLS` | Comma-separated TURN/TURNS URLs issued by `/meetings/:meetingId/ice-servers` | `turn:turn.yourdomain.com:3478,turns:turn.yourdomain.com:5349` |
| `TURN_SECRET` | HMAC-SHA1 ephemeral TURN secret (never put in client bundle) | Set securely in Render dashboard |
| `TURN_STATIC_USERNAME` / `TURN_STATIC_CREDENTIAL` | Optional static TURN credentials when `TURN_SECRET` is unset | Set securely in Render dashboard |
| `TURN_CREDENTIAL_TTL_SECONDS` | Ephemeral TURN credential TTL in seconds (`60`–`86400`) | `3600` |
| `TRANSLATION_PROVIDER` | `"none"` or `"libretranslate"` | `none` (or `libretranslate` with HTTPS URL) |
| `TRANSLATION_API_URL` | Required only when `TRANSLATION_PROVIDER=libretranslate` | `https://your-libretranslate-host/translate` |
| `TRANSLATION_API_KEY` | Optional API key for LibreTranslate | Optional |

---

## 2. Frontend Deployment (Vercel / Cloudflare Pages)

1. **Framework Preset:** Vite
2. **Root Directory:** `client`
3. **Build Command:** `npm run build`
4. **Output Directory:** `dist`
5. **SPA Routing & Security Headers:**
   - **Vercel:** Included in `client/vercel.json`.
   - **Cloudflare Pages:** Leave `dist` as the build output directory with no `404.html` file so Cloudflare Pages automatically serves `index.html` fallback for SPA routes; `client/public/_headers` enforces `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy` (configured for external `/theme-init.js`, Razorpay checkout & iframe, Render HTTPS/WSS, and S3/R2 media).

### Required Frontend Environment Variables

| Variable | Description | Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Full backend API base URL | `https://learnstream-api.onrender.com/api/v1` |
| `VITE_WEBRTC_ICE_SERVERS` | Optional JSON array of STUN/TURN servers (recommended for cross-network WebRTC meetings) | `[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:...","username":"...","credential":"..."}]` |

---

## 3. Razorpay Webhook Setup (Test Mode)

1. In Razorpay Dashboard (**Test Mode**), open **Account & Settings -> Webhooks -> Add New Webhook**.
2. Set Webhook URL to: `https://<your-render-backend>/api/v1/subscriptions/webhook`
3. Generate and store the Webhook Secret in `RAZORPAY_WEBHOOK_SECRET` on your backend host.
4. Enable events:
   - `payment.captured`
   - `order.paid`
   - `payment.failed`
5. The backend verifies `x-razorpay-signature` against raw request bytes using HMAC-SHA256 (`timingSafeEqual`), validates order amounts and uniqueness, ignores late `payment.failed` events for already-paid orders, and deduplicates `x-razorpay-event-id`.

---

## 4. Production Email Delivery on Render (Brevo / Resend HTTPS API)

Render Free Web Services block outbound SMTP connections (ports `25`, `465`, and `587`), which causes `ETIMEDOUT` when using `MAIL_TRANSPORT=smtp`.

### Option A — Brevo HTTPS API (`brevo`)
1. In your Brevo dashboard, verify a sender email or domain under **Senders, Domains & Dedicated IPs** and generate a transactional API key (**SMTP & API -> API Keys**).
2. Set in Render environment variables:
   - `MAIL_TRANSPORT=brevo`
   - `BREVO_API_KEY=<your-brevo-api-key>`
   - `BREVO_FROM_EMAIL=LearnStream <your_verified_sender@yourdomain.com>`

### Option B — Resend HTTPS API (`resend`)
1. Create an API key in Resend and verify your sending domain (or use Resend's permitted test sender rules during initial setup).
2. Set in Render environment variables:
   - `MAIL_TRANSPORT=resend`
   - `RESEND_API_KEY=<your-resend-api-key>`
   - `RESEND_FROM_EMAIL=LearnStream <no-reply@yourdomain.com>`

Keep `MAIL_TRANSPORT=smtp` (Gmail SMTP) or `MAIL_TRANSPORT=json` in `server/.env` for local development.

---

## 5. Known Operational Notes Before Full Production Launch

- **Sample Media Storage:** Demo lessons stream and download from `server/assets/` (`videos/` and `subtitles/`) via `server/src/services/storage.service.js`. Ephemeral cloud filesystems (such as Render free tier) do not persist runtime uploads and are only suitable for bundled read-only demo assets; see [Media & WebRTC Scaling Architecture](MEDIA_AND_WEBRTC_ARCHITECTURE.md) for S3/R2 signed-URL setup, TURN configuration, and Redis horizontal scaling.
- **Socket.IO Scaling:** Active meeting participant state is stored per server process (`rooms` Map). Multi-instance horizontal scaling requires a single sticky-session node or Redis Socket.IO adapter + Redis room store.
- **WebRTC TURN Relay:** Default config uses public Google STUN servers (`stun.l.google.com`), which fail behind symmetric NATs or strict corporate firewalls unless a paid/managed TURN server is configured in `VITE_WEBRTC_ICE_SERVERS`.
- **In-Memory Rate Limiters:** `express-rate-limit` uses default memory store per instance; switch to a shared Redis store if running multiple API replicas.
