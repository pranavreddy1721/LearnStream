# LearnStream

A subscription-based video learning platform built with the MERN stack (MongoDB, Express.js, React + Vite, Node.js), Socket.IO, WebRTC, and Tailwind CSS.

## Project Structure

- `client/` — React + Vite + Tailwind CSS frontend
- `server/` — Node.js + Express + Mongoose REST API & Socket.IO signaling server

## Local Setup

1. Configure environment variables:
   - Copy `server/.env.example` to `server/.env` and configure `MONGO_URI`, `CLIENT_URL`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET` (minimum 32 characters each, and distinct).
   - Copy `client/.env.example` to `client/.env` (`VITE_API_BASE_URL=http://localhost:5000/api/v1`).
2. Install dependencies:
   - `npm --prefix server install`
   - `npm --prefix client install`
3. Run development servers:
   - Backend: `npm run dev:server` (defaults to `http://localhost:5000`)
   - Frontend: `npm run dev:client` (defaults to `http://localhost:5173`)
4. Verify API health:
   - `GET http://localhost:5000/api/v1/health`

## Email Delivery (Brevo, Resend HTTPS APIs & Local Gmail SMTP)

LearnStream supports four email transports in [mail.service.js](server/src/services/mail.service.js) configured via `server/.env`:

- `MAIL_TRANSPORT=json` — Local preview mode (logs OTP/reset email previews to the backend console in `development`; blocked in `production`).
- `MAIL_TRANSPORT=smtp` — Nodemailer SMTP (recommended for **local development** with Gmail SMTP).
- `MAIL_TRANSPORT=brevo` — **Brevo v3 HTTPS API** (`BREVO_API_KEY` + verified `BREVO_FROM_EMAIL`), works on cloud hosts such as Render Free where outbound SMTP ports are blocked.
- `MAIL_TRANSPORT=resend` — Official **Resend HTTPS API** (`RESEND_API_KEY` + `RESEND_FROM_EMAIL`), also works over HTTPS on Render Free.

### Production Cloud Setup with Brevo (`brevo`) or Resend (`resend`)
```env
# Option A: Brevo
MAIL_TRANSPORT=brevo
BREVO_API_KEY=your_brevo_api_key
BREVO_FROM_EMAIL=LearnStream <your_verified_sender@yourdomain.com>

# Option B: Resend
# MAIL_TRANSPORT=resend
# RESEND_API_KEY=your_resend_api_key
# RESEND_FROM_EMAIL=LearnStream <no-reply@yourdomain.com>
```

### Local Development Setup with Gmail SMTP (`smtp`)
1. Enable **2-Step Verification** on the Google account you want to send from.
2. Generate a **16-character Google App Password** for Mail (`Google Account -> Security -> 2-Step Verification -> App passwords`).
3. Update `server/.env` with placeholder-free values (never commit real secrets):

```env
MAIL_TRANSPORT=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_gmail_address@gmail.com
SMTP_PASS=your_16_character_app_password
SMTP_FROM=LearnStream <your_gmail_address@gmail.com>
```

- Use `SMTP_PORT=587` with `SMTP_SECURE=false` for STARTTLS, or `SMTP_PORT=465` with `SMTP_SECURE=true` for implicit TLS.
- After editing `server/.env`, restart `npm run dev:server` so `server/src/config/env.js` reloads the updated configuration (`nodemon` watches `.js`/`.json` files, not `.env`).
- If SMTP authentication fails or a recipient is rejected, LearnStream returns HTTP `503` and rolls back the pending OTP without exposing your App Password or OTP codes in logs.

## Optional Integrations

- **Razorpay Test Mode:** Set `RAZORPAY_KEY_ID` (`rzp_test_*` only), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `server/.env`.
- **Persistent Object Storage (Cloudflare R2 / AWS S3):** Set `MEDIA_STORAGE_PROVIDER=r2` (or `s3`) along with `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` (defaults to local `server/assets/` fallback). See [Media & WebRTC Architecture](docs/MEDIA_AND_WEBRTC_ARCHITECTURE.md).
- **WebRTC TURN Relay Delivery:** Set `TURN_URLS` and `TURN_SECRET` (or static credentials) in `server/.env` so `/api/v1/meetings/:meetingId/ice-servers` issues ephemeral TURN credentials to authenticated meeting participants.
- **Multilingual Comment Translation:** Set `TRANSLATION_PROVIDER=libretranslate`, `TRANSLATION_API_URL`, and optional `TRANSLATION_API_KEY` in `server/.env` (defaults to `"none"`).

## Deployment & Security

- [Deployment Guide](docs/DEPLOYMENT.md) — Cloudflare Pages, Render, MongoDB Atlas, Brevo/Resend, Razorpay, R2/S3, and TURN environment setup.
- [Security & Credential Rotation Runbook](docs/SECURITY_AND_ROTATION.md) — Credential rotation checklist and `git filter-repo` cleanup procedure.

## Verification Commands

- Server ESLint: `npm --prefix server run lint`
- Client ESLint: `npm --prefix client run lint`
- Client Unit Tests: `npm --prefix client test`
- Frontend Production Build: `npm --prefix client run build`
- Backend Unit & Integration Tests: `npm --prefix server test`
