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

## Email Delivery & Gmail SMTP Setup

LearnStream uses Nodemailer (`server/src/services/mail.service.js`) driven entirely by environment variables in `server/.env`. Never hardcode credentials or commit `.env` files.

### Local Preview Mode (`json`)
When external SMTP is not configured, set `MAIL_TRANSPORT=json` in `server/.env`. In `development`, OTP previews are printed in the backend server terminal without sending real emails. In `production`, `MAIL_TRANSPORT=smtp` is strictly required.

### Real Email Delivery with Gmail SMTP (`smtp`)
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
- **Multilingual Comment Translation:** Set `TRANSLATION_PROVIDER=libretranslate`, `TRANSLATION_API_URL`, and optional `TRANSLATION_API_KEY` in `server/.env` (defaults to `"none"`).
- **WebRTC ICE / TURN Servers:** Optionally set `VITE_WEBRTC_ICE_SERVERS` JSON in `client/.env` (defaults to public Google STUN servers).

## Deployment

See [Deployment Guide](docs/DEPLOYMENT.md) for Vercel, Render, MongoDB Atlas, Gmail SMTP, and Razorpay webhook environment variables.

## Verification Commands

- Server ESLint: `npm --prefix server run lint`
- Client ESLint: `npm --prefix client run lint`
- Frontend Production Build: `npm --prefix client run build`
- Backend Unit & Integration Tests: `npm --prefix server test`
