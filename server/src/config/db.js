import mongoose from "mongoose";
import { env } from "./env.js";

const READY_STATE_LABELS = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

let listenersRegistered = false;

function registerConnectionListeners() {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on("error", (error) => {
    console.error(`MongoDB runtime error: ${error.message}`);
  });

  mongoose.connection.on("disconnected", () => {
    if (env.nodeEnv !== "test") {
      console.warn("MongoDB disconnected");
    }
  });

  listenersRegistered = true;
}

export function getDatabaseStatus() {
  return READY_STATE_LABELS[mongoose.connection.readyState] ?? "unknown";
}

export async function connectDB() {
  registerConnectionListeners();

  try {
    const connection = await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: env.nodeEnv === "production" ? 15000 : 5000,
      maxPoolSize: 20,
      socketTimeoutMS: 45000,
    });

    console.info(`MongoDB connected: ${connection.connection.host}`);
    return true;
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);

    if (env.nodeEnv === "production") {
      throw error;
    }

    return false;
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
