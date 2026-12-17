import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = path.resolve(__dirname, "../../assets");
const LOCAL_ASSET_DIRS = Object.freeze({
  videos: path.join(ASSETS_ROOT, "videos"),
  subtitles: path.join(ASSETS_ROOT, "subtitles"),
});

export function resolveSafeLocalAssetPath(category, assetKey) {
  const baseDir = LOCAL_ASSET_DIRS[category];
  if (!baseDir) {
    throw new ApiError(400, "Unsupported media asset category");
  }

  const raw = String(assetKey || "").trim();
  const safeName = path.basename(raw);
  if (
    !safeName ||
    safeName === "." ||
    safeName === ".." ||
    safeName !== raw ||
    raw.includes("/") ||
    raw.includes("\\")
  ) {
    throw new ApiError(400, "Invalid media asset path");
  }

  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new ApiError(400, "Invalid media asset path");
  }

  return resolved;
}

export function buildObjectStorageKey(category, assetKey, prefix = env.mediaStorage.s3KeyPrefix) {
  const safeName = path.basename(String(assetKey || "").trim());
  const cleanPrefix = String(prefix || "learnstream-media").replace(/^\/+|\/+$/g, "");
  return `${cleanPrefix}/${category}/${safeName}`;
}

export function createMediaStorageService(options = {}) {
  const provider = options.provider || env.mediaStorage.provider;
  const s3Signer = options.s3Signer || null;

  return {
    getProviderStatus() {
      return {
        provider,
        localFallbackAvailable: fs.existsSync(LOCAL_ASSET_DIRS.videos),
        s3Configured: Boolean(env.mediaStorage.s3Bucket && env.mediaStorage.s3Region),
      };
    },

    resolveLocalAsset(category, assetKey) {
      return resolveSafeLocalAssetPath(category, assetKey);
    },

    async resolveMediaDelivery({ category, assetKey, contentDisposition = "inline", expiresInSeconds = 300 }) {
      if (provider === "s3") {
        if (!s3Signer) {
          throw new ApiError(
            503,
            "Object storage signer is not initialized. Install and inject an S3/R2 signer or switch MEDIA_STORAGE_PROVIDER=local."
          );
        }

        const key = buildObjectStorageKey(category, assetKey, options.s3KeyPrefix);
        const signedUrl = await s3Signer.getSignedGetUrl({
          bucket: options.s3Bucket || env.mediaStorage.s3Bucket,
          key,
          contentDisposition,
          expiresInSeconds,
        });

        return {
          mode: "signed_url",
          key,
          url: signedUrl,
        };
      }

      return {
        mode: "local",
        filePath: resolveSafeLocalAssetPath(category, assetKey),
      };
    },
  };
}
