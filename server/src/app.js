import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware.js";
import { createApiV1Router } from "./routes/index.js";

export function createApp(options = {}) {
  const app = express();
  app.set("trust proxy", env.trustProxy);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    })
  );

  if (env.nodeEnv !== "test") {
    app.use(morgan("dev"));
  }

  app.use(
    express.json({
      limit: "64kb",
      verify: (req, _res, buf) => {
        if (req.originalUrl?.startsWith("/api/v1/subscriptions/webhook")) {
          req.rawBody = buf.toString("utf8");
        }
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: "16kb" }));
  app.use(cookieParser());

  app.use("/api/v1", createApiV1Router(options));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
