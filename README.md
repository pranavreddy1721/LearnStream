<div align="center">

<img src="screenshots/learnstream-banner.png" alt="LearnStream" width="100%"/>

<br/>

**A full-stack learning platform for structured courses, secure video lessons and live study meetings.**

<br/>

[![Live](https://img.shields.io/badge/Live_Application-1E88E5?style=flat-square&logo=googlechrome&logoColor=white)](https://learnstream-czv.pages.dev)
[![API Health](https://img.shields.io/badge/API_Health-26A69A?style=flat-square&logo=render&logoColor=white)](https://learnstream-backend-pg76.onrender.com/api/v1/health)
[![Source](https://img.shields.io/badge/Source_Code-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/pranavreddy1721/LearnStream)
![Tests](https://img.shields.io/badge/tests-81_passing-2EA043?style=flat-square)
![Payments](https://img.shields.io/badge/Razorpay-Test_Mode-3395FF?style=flat-square&logo=razorpay&logoColor=white)

</div>

---

## About

LearnStream brings course discovery, lesson playback, progress tracking, downloadable lessons, subscription plans and live study meetings into one web application.

The frontend is a React app and the backend is an Express API on MongoDB. The API handles authentication, protected video access, subscription limits and payment verification. Live meetings use WebRTC with Socket.IO for signalling, and transactional email is sent through Brevo. All screenshots below come from the deployed application.

<table>
<tr>
<td width="33%" valign="top">

**Structured learning**<br/>
Catalogue, lessons, a learner dashboard and progress tracking that remembers where you stopped.

</td>
<td width="33%" valign="top">

**Protected delivery**<br/>
Short-lived stream tokens, byte-range playback and server-side plan and download limits.

</td>
<td width="33%" valign="top">

**Live collaboration**<br/>
Study rooms over WebRTC with participant limits, locking and join-by-code or link.

</td>
</tr>
</table>

## Screenshots

**Dashboard.** Enrolled courses, completed lessons, overall progress, watch time and a shortcut to resume learning.

![Learner dashboard](screenshots/dashboard.png)

**Course player.** Video playback with the lesson list, progress, playback controls and lesson actions.

![Course player](screenshots/course-player.png)

**Course catalogue.** Search by title or topic and filter by category and level.

![Course catalogue](screenshots/course-catalog.png)

**Live meetings.** Create a room with a participant limit and lock controls, or join with a meeting code or link.

![Live meetings](screenshots/live-meetings.png)

**Subscription plans.** Free, Bronze, Silver and Gold, each with its own playback, device and download allowances.

![Subscription plans](screenshots/subscription-plans.png)

## Features

| Area | Details |
|---|---|
| Courses | Catalogue with search and filters, lesson organization, learner dashboard, progress tracking |
| Video | Protected streaming with short-lived stream tokens, token renewal and byte-range delivery |
| Downloads | Plan-based access with daily and monthly quotas enforced on the server |
| Meetings | WebRTC sessions, Socket.IO signalling, authenticated participants, room locking |
| Plans and payments | Free, Bronze, Silver and Gold tiers; Razorpay checkout with server-side signature verification |
| Accounts | JWT access and refresh tokens, email OTP verification, password reset |
| Devices | Trusted-device management with limits that depend on the plan |
| Discussions | Comments, replies, reactions, editing, deletion, sorting and translation |
| Interface | Responsive layout, light and dark themes, automatic switching on an IST schedule |

## Tech stack

<table>
<tr>
<th align="left" width="130">Frontend</th>
<td align="center" width="120"><img src="https://cdn.simpleicons.org/react/61DAFB" width="36" alt="React"/><br/><sub>React 19</sub></td>
<td align="center" width="120"><img src="https://cdn.simpleicons.org/vite/646CFF" width="36" alt="Vite"/><br/><sub>Vite 6</sub></td>
<td align="center" width="120"><img src="https://cdn.simpleicons.org/tailwindcss/06B6D4" width="36" alt="Tailwind CSS"/><br/><sub>Tailwind CSS 4</sub></td>
<td align="center" width="120"><img src="https://cdn.simpleicons.org/javascript/F7DF1E" width="36" alt="JavaScript"/><br/><sub>JavaScript</sub></td>
</tr>
<tr>
<th align="left">Backend</th>
<td align="center"><img src="https://cdn.simpleicons.org/nodedotjs/339933" width="36" alt="Node.js"/><br/><sub>Node.js</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/express/808080" width="36" alt="Express"/><br/><sub>Express 5</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/jsonwebtokens/D63AFF" width="36" alt="JSON Web Tokens"/><br/><sub>JWT</sub></td>
<td></td>
</tr>
<tr>
<th align="left">Database</th>
<td align="center"><img src="https://cdn.simpleicons.org/mongodb/47A248" width="36" alt="MongoDB"/><br/><sub>MongoDB Atlas</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/mongoose/880000" width="36" alt="Mongoose"/><br/><sub>Mongoose 9</sub></td>
<td></td>
<td></td>
</tr>
<tr>
<th align="left">Real-time</th>
<td align="center"><img src="https://cdn.simpleicons.org/socketdotio/808080" width="36" alt="Socket.IO"/><br/><sub>Socket.IO</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/webrtc/808080" width="36" alt="WebRTC"/><br/><sub>WebRTC</sub></td>
<td></td>
<td></td>
</tr>
<tr>
<th align="left">Integrations</th>
<td align="center"><img src="https://cdn.simpleicons.org/razorpay/3395FF" width="36" alt="Razorpay"/><br/><sub>Razorpay</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/brevo/0B996E" width="36" alt="Brevo"/><br/><sub>Brevo</sub></td>
<td></td>
<td></td>
</tr>
<tr>
<th align="left">Hosting</th>
<td align="center"><img src="https://cdn.simpleicons.org/cloudflare/F38020" width="36" alt="Cloudflare Pages"/><br/><sub>Cloudflare Pages</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/render/46E3B7" width="36" alt="Render"/><br/><sub>Render</sub></td>
<td align="center"><img src="https://cdn.simpleicons.org/mongodb/47A248" width="36" alt="MongoDB Atlas"/><br/><sub>MongoDB Atlas</sub></td>
<td></td>
</tr>
</table>

## Running locally

You need Node.js, npm, Git and a MongoDB database (local or Atlas).

```bash
git clone https://github.com/pranavreddy1721/LearnStream.git
cd LearnStream
```

Backend:

```bash
cd server
npm install
```

Create `server/.env` based on `server/.env.example`. It needs the database connection, JWT secrets, email provider, payment configuration, frontend origin and media storage settings. Do not commit this file.

```bash
npm run dev
```

Frontend, in a second terminal:

```bash
cd client
npm install
npm run dev
```

Vite prints the local URL when it starts. Script names are listed in each package's `package.json`.

## Tests

The last full verification gave these results:

| Check | Result |
|---|---|
| Backend tests | 73 passed |
| Frontend tests | 8 passed |
| Backend lint | Passed |
| Frontend lint | Passed |
| Frontend production build | Passed |

To run them again:

```bash
# backend
cd server
npm test
npm run lint

# frontend
cd ../client
npm test
npm run lint
npm run build
```

## Deployment

| Part | Host | URL |
|---|---|---|
| Frontend | <img src="https://cdn.simpleicons.org/cloudflare/F38020" height="16" alt=""/> Cloudflare Pages | [learnstream-czv.pages.dev](https://learnstream-czv.pages.dev) |
| API | <img src="https://cdn.simpleicons.org/render/46E3B7" height="16" alt=""/> Render | [learnstream-backend-pg76.onrender.com](https://learnstream-backend-pg76.onrender.com) |
| Health check | <img src="https://cdn.simpleicons.org/render/46E3B7" height="16" alt=""/> Render | [/api/v1/health](https://learnstream-backend-pg76.onrender.com/api/v1/health) |
| Database | <img src="https://cdn.simpleicons.org/mongodb/47A248" height="16" alt=""/> MongoDB Atlas | Hosted cluster |

## Security

- JWT authentication with protected routes
- Hashed passwords and email verification
- Short-lived tokens for video playback, renewed while a lesson is playing, with non-cacheable media responses
- Subscription and download quotas checked on the server
- Authenticated meeting participants and rate-limited meeting chat
- Security headers on the deployed frontend
- Secrets kept in environment variables, Git history cleaned of credentials

More detail is in [`docs/SECURITY_AND_ROTATION.md`](docs/SECURITY_AND_ROTATION.md).

Production media storage and TURN availability depend on how that infrastructure is configured.

## Repository layout

```text
LearnStream/
├── client/        React frontend (src, tests, public)
├── server/        Express API (src, tests, .env.example)
├── docs/          Security notes
├── screenshots/   Images used in this README
└── README.md
```

## Future work

- Object storage for production course media
- Managed TURN service for users on restrictive networks
- Redis-backed coordination before running more than one backend instance
- Learning analytics

## Contributing

Issues and pull requests are welcome. Fork the repository, create a branch, test your change and open a pull request with a short description.

## License

No license has been added yet. Add a `LICENSE` file before reusing or redistributing the code.

---

<div align="center">

Built by Pranav

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/pranavreddy1721)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://linkedin.com/in/pranavreddy1721)
[![Portfolio](https://img.shields.io/badge/Portfolio-1E88E5?style=flat-square&logo=googlechrome&logoColor=white)](https://portfolio-pranav.pages.dev)

</div>
