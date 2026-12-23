import http from "node:http";
import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { seedSampleCourses } from "./modules/courses/course.seed.js";
import { seedSubscriptionPlans } from "./modules/subscriptions/subscription.seed.js";
import { attachMeetingSocketServer } from "./sockets/meeting.socket.js";
import { createApp } from "./app.js";

let server;
let meetingSocketApi;

async function startServer() {
  const isConnected = await connectDB();
  if (isConnected && env.nodeEnv !== "test") {
    const [planSeed, seedResult] = await Promise.all([
      seedSubscriptionPlans(),
      seedSampleCourses(),
    ]);
    if (planSeed.seeded) {
      console.info(`Seeded ${planSeed.createdCount} LearnStream subscription plans`);
    }
    if (seedResult.seeded) {
      console.info(`Seeded ${seedResult.coursesCount} sample LearnStream courses`);
    }
  }

  const app = createApp();
  server = http.createServer(app);
  meetingSocketApi = attachMeetingSocketServer(server);
  app.set("meetingNotifier", meetingSocketApi);

  server.listen(env.port, () => {
    console.info(`LearnStream API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

async function shutdown(signal) {
  console.info(`Received ${signal}, shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing process exit.");
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  if (meetingSocketApi?.io) {
    await new Promise((resolve) => meetingSocketApi.io.close(resolve));
  }

  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  await disconnectDB();
  clearTimeout(forceExitTimer);
  process.exit(0);
}

process.on("SIGINT", () => {
  shutdown("SIGINT").catch(() => process.exit(1));
});

process.on("SIGTERM", () => {
  shutdown("SIGTERM").catch(() => process.exit(1));
});

startServer().catch((error) => {
  console.error("Failed to start LearnStream API:", error.message);
  process.exit(1);
});
