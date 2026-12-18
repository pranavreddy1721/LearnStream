import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = path.resolve(__dirname, "../../assets");
const LOCAL_ASSET_DIRS = Object.freeze({
  videos: path.join(ASSETS_ROOT, "videos"),
  subtitles: path.join(ASSETS_ROOT, "subtitles"),
});

const CATEGORY_CONTENT_TYPES = Object.freeze({
  videos: "video/mp4",
  subtitles: "text/vtt; charset=utf-8",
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
  if (!safeName || safeName === "." || safeName === "..") {
    throw new ApiError(400, "Invalid media asset key");
  }
  const cleanPrefix = String(prefix || "learnstream-media").replace(/^\/+|\/+$/g, "");
  return `${cleanPrefix}/${category}/${safeName}`;
}

export function parseByteRange(rangeHeader, fileSize) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(String(rangeHeader).trim());
  if (!match) {
    throw new ApiError(416, "Invalid Range header");
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : fileSize - 1;
  const end = Math.min(requestedEnd, fileSize - 1);

  if (!Number.isInteger(start) || !Number.isInteger(end) || start >= fileSize || start > end) {
    throw new ApiError(416, "Requested range not satisfiable");
  }

  return {
    start,
    end,
    chunkSize: end - start + 1,
  };
}

function isS3NotFoundError(error) {
  return (
    error?.name === "NotFound" ||
    error?.name === "NoSuchKey" ||
    error?.Code === "NoSuchKey" ||
    error?.$metadata?.httpStatusCode === 404
  );
}

function toNodeReadable(body) {
  if (!body) {
    throw new ApiError(502, "Media object stream returned empty body");
  }
  if (typeof body.pipe === "function") {
    return body;
  }
  if (typeof body.transformToWebStream === "function") {
    return Readable.fromWeb(body.transformToWebStream());
  }
  if (typeof body.getReader === "function") {
    return Readable.fromWeb(body);
  }
  if (Buffer.isBuffer(body) || typeof body === "string" || body instanceof Uint8Array) {
    return Readable.from(body);
  }
  throw new ApiError(502, "Unsupported object stream type");
}

async function streamToUtf8(body) {
  if (typeof body?.transformToString === "function") {
    return body.transformToString("utf8");
  }

  const readable = toNodeReadable(body);
  const chunks = [];
  for await (const chunk of readable) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function createMediaStorageService(options = {}) {
  const provider =
    String(options.provider || env.mediaStorage.provider).toLowerCase() === "r2"
      ? "s3"
      : options.provider || env.mediaStorage.provider;

  const s3Bucket = options.s3Bucket ?? env.mediaStorage.s3Bucket;
  const s3Region = options.s3Region ?? env.mediaStorage.s3Region ?? "auto";
  const s3Endpoint = options.s3Endpoint ?? env.mediaStorage.s3Endpoint;
  const s3AccessKeyId = options.s3AccessKeyId ?? env.mediaStorage.s3AccessKeyId;
  const s3SecretAccessKey = options.s3SecretAccessKey ?? env.mediaStorage.s3SecretAccessKey;
  const s3ForcePathStyle = options.s3ForcePathStyle ?? env.mediaStorage.s3ForcePathStyle ?? false;
  const s3KeyPrefix = options.s3KeyPrefix ?? env.mediaStorage.s3KeyPrefix;
  const defaultSignedUrlTtl =
    options.s3SignedUrlExpiresSeconds ?? env.mediaStorage.s3SignedUrlExpiresSeconds ?? 300;

  let s3Client = options.s3Client || null;
  if (!s3Client && provider === "s3" && s3Bucket && s3Region && s3AccessKeyId && s3SecretAccessKey) {
    s3Client = new S3Client({
      region: s3Region,
      ...(s3Endpoint ? { endpoint: s3Endpoint } : {}),
      forcePathStyle: Boolean(s3ForcePathStyle),
      credentials: {
        accessKeyId: s3AccessKeyId,
        secretAccessKey: s3SecretAccessKey,
      },
    });
  }

  const s3Signer =
    options.s3Signer ||
    (s3Client
      ? {
          async getSignedGetUrl({ bucket, key, contentDisposition, expiresInSeconds }) {
            const command = new GetObjectCommand({
              Bucket: bucket,
              Key: key,
              ...(contentDisposition ? { ResponseContentDisposition: contentDisposition } : {}),
            });
            return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
          },
        }
      : null);

  function requireS3Client() {
    if (!s3Client || !s3Bucket) {
      throw new ApiError(
        503,
        "Object storage client is not initialized. Configure S3/R2 credentials or switch MEDIA_STORAGE_PROVIDER=local."
      );
    }
    return s3Client;
  }

  return {
    getProviderStatus() {
      return {
        provider,
        localFallbackAvailable: fs.existsSync(LOCAL_ASSET_DIRS.videos),
        s3Configured: Boolean(s3Bucket && s3Region && (s3Client || s3Signer)),
        endpointConfigured: Boolean(s3Endpoint),
      };
    },

    resolveLocalAsset(category, assetKey) {
      return resolveSafeLocalAssetPath(category, assetKey);
    },

    async objectExists({ category, assetKey }) {
      if (provider === "s3") {
        const client = requireS3Client();
        const key = buildObjectStorageKey(category, assetKey, s3KeyPrefix);
        try {
          await client.send(new HeadObjectCommand({ Bucket: s3Bucket, Key: key }));
          return true;
        } catch (error) {
          if (isS3NotFoundError(error)) {
            return false;
          }
          throw error;
        }
      }

      const filePath = resolveSafeLocalAssetPath(category, assetKey);
      return fs.existsSync(filePath);
    },

    async uploadObject({ category, assetKey, body, contentType }) {
      const resolvedContentType =
        contentType || CATEGORY_CONTENT_TYPES[category] || "application/octet-stream";

      if (provider === "s3") {
        const client = requireS3Client();
        const key = buildObjectStorageKey(category, assetKey, s3KeyPrefix);
        await client.send(
          new PutObjectCommand({
            Bucket: s3Bucket,
            Key: key,
            Body: body,
            ContentType: resolvedContentType,
          })
        );
        return { provider: "s3", bucket: s3Bucket, key, contentType: resolvedContentType };
      }

      const filePath = resolveSafeLocalAssetPath(category, assetKey);
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      await fs.promises.writeFile(filePath, body);
      return { provider: "local", filePath, contentType: resolvedContentType };
    },

    async deleteObject({ category, assetKey }) {
      if (provider === "s3") {
        const client = requireS3Client();
        const key = buildObjectStorageKey(category, assetKey, s3KeyPrefix);
        await client.send(new DeleteObjectCommand({ Bucket: s3Bucket, Key: key }));
        return { deleted: true, key };
      }

      const filePath = resolveSafeLocalAssetPath(category, assetKey);
      if (!fs.existsSync(filePath)) {
        return { deleted: false, filePath };
      }
      await fs.promises.unlink(filePath);
      return { deleted: true, filePath };
    },

    async resolveMediaDelivery({
      category,
      assetKey,
      contentDisposition = "inline",
      expiresInSeconds = defaultSignedUrlTtl,
    }) {
      if (provider === "s3") {
        if (!s3Signer || !s3Bucket) {
          throw new ApiError(
            503,
            "Object storage signer is not initialized. Configure S3/R2 credentials or switch MEDIA_STORAGE_PROVIDER=local."
          );
        }

        const key = buildObjectStorageKey(category, assetKey, s3KeyPrefix);
        const signedUrl = await s3Signer.getSignedGetUrl({
          bucket: s3Bucket,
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

    async getObjectMetadata({ category, assetKey }) {
      if (provider === "s3") {
        const client = requireS3Client();
        const key = buildObjectStorageKey(category, assetKey, s3KeyPrefix);
        try {
          const head = await client.send(new HeadObjectCommand({ Bucket: s3Bucket, Key: key }));
          return {
            provider: "s3",
            key,
            fileSize: Number(head.ContentLength || 0),
            contentType:
              head.ContentType || CATEGORY_CONTENT_TYPES[category] || "application/octet-stream",
          };
        } catch (error) {
          if (isS3NotFoundError(error)) {
            throw new ApiError(
              404,
              category === "subtitles" ? "Subtitle file not found" : "Video file not found"
            );
          }
          throw error;
        }
      }

      const filePath = resolveSafeLocalAssetPath(category, assetKey);
      if (!fs.existsSync(filePath)) {
        throw new ApiError(
          404,
          category === "subtitles" ? "Subtitle file not found" : "Video file not found"
        );
      }

      const stat = await fs.promises.stat(filePath);
      return {
        provider: "local",
        filePath,
        fileSize: stat.size,
        contentType: CATEGORY_CONTENT_TYPES[category] || "application/octet-stream",
      };
    },

    async getObjectStream({ category, assetKey, rangeHeader = null }) {
      const metadata = await this.getObjectMetadata({ category, assetKey });
      const { fileSize, contentType } = metadata;

      if (!rangeHeader) {
        if (provider === "s3") {
          const client = requireS3Client();
          const result = await client.send(
            new GetObjectCommand({ Bucket: s3Bucket, Key: metadata.key })
          );
          return {
            statusCode: 200,
            fileSize,
            headers: {
              "Content-Length": fileSize,
              "Content-Type": contentType,
              "Accept-Ranges": "bytes",
              "Cache-Control": "no-store",
            },
            stream: toNodeReadable(result.Body),
          };
        }

        return {
          statusCode: 200,
          fileSize,
          headers: {
            "Content-Length": fileSize,
            "Content-Type": contentType,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
          stream: fs.createReadStream(metadata.filePath),
        };
      }

      const { start, end, chunkSize } = parseByteRange(rangeHeader, fileSize);
      const headers = {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunkSize,
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      };

      if (provider === "s3") {
        const client = requireS3Client();
        const result = await client.send(
          new GetObjectCommand({
            Bucket: s3Bucket,
            Key: metadata.key,
            Range: `bytes=${start}-${end}`,
          })
        );
        return {
          statusCode: 206,
          fileSize,
          headers,
          stream: toNodeReadable(result.Body),
        };
      }

      return {
        statusCode: 206,
        fileSize,
        headers,
        stream: fs.createReadStream(metadata.filePath, { start, end }),
      };
    },

    async readTextObject({ category, assetKey }) {
      if (provider === "s3") {
        const client = requireS3Client();
        const key = buildObjectStorageKey(category, assetKey, s3KeyPrefix);
        try {
          const result = await client.send(new GetObjectCommand({ Bucket: s3Bucket, Key: key }));
          return streamToUtf8(result.Body);
        } catch (error) {
          if (isS3NotFoundError(error)) {
            throw new ApiError(404, "Subtitle file not found");
          }
          throw error;
        }
      }

      const filePath = resolveSafeLocalAssetPath(category, assetKey);
      if (!fs.existsSync(filePath)) {
        throw new ApiError(404, "Subtitle file not found");
      }

      return fs.promises.readFile(filePath, "utf8");
    },
  };
}
