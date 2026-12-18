import crypto from "node:crypto";
import { env } from "../config/env.js";

function normalizeIp(rawIp) {
  if (!rawIp || typeof rawIp !== "string") {
    return "Unknown";
  }

  const firstIp = rawIp.split(",")[0].trim();
  if (firstIp.startsWith("::ffff:")) {
    return firstIp.slice(7);
  }
  return firstIp || "Unknown";
}

function isPrivateOrLocalIp(ip) {
  if (ip === "127.0.0.1" || ip === "::1" || ip === "localhost") {
    return true;
  }

  if (ip.startsWith("10.") || ip.startsWith("192.168.")) {
    return true;
  }

  const match172 = /^172\.(\d+)\./.exec(ip);
  if (match172) {
    const secondOctet = Number(match172[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }

  return false;
}

function parseBrowser(userAgent) {
  if (/Edg\//i.test(userAgent)) return "Edge";
  if (/OPR\/|Opera/i.test(userAgent)) return "Opera";
  if (/Chrome\//i.test(userAgent) && !/Chromium/i.test(userAgent)) return "Chrome";
  if (/Firefox\//i.test(userAgent)) return "Firefox";
  if (/Safari\//i.test(userAgent) && !/Chrome\//i.test(userAgent)) return "Safari";
  if (/PostmanRuntime/i.test(userAgent)) return "Postman";
  if (/curl\//i.test(userAgent)) return "curl";
  return "Unknown";
}

function parseOs(userAgent) {
  if (/Windows NT/i.test(userAgent)) return "Windows";
  if (/Android/i.test(userAgent)) return "Android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS";
  if (/Mac OS X|Macintosh/i.test(userAgent)) return "macOS";
  if (/Linux/i.test(userAgent)) return "Linux";
  return "Unknown";
}

export function deriveApproximateLocation(req, ipAddress, geoProvider = env.geoHeaderProvider) {
  let city = "";
  let country = "";

  if (geoProvider === "vercel") {
    city = req.get("x-vercel-ip-city")?.trim() || "";
    country = req.get("x-vercel-ip-country")?.trim() || "";
  } else if (geoProvider === "cloudflare") {
    country = req.get("cf-ipcountry")?.trim() || "";
  }

  if (city && country && country !== "XX") {
    return `${city}, ${country}`.slice(0, 80);
  }

  if (country && country !== "XX") {
    return country.slice(0, 40);
  }

  if (ipAddress !== "Unknown" && isPrivateOrLocalIp(ipAddress)) {
    return "Local Network";
  }

  return "Unavailable";
}

export function extractRequestDevice(req, customDeviceName) {
  const userAgent = (req.get("user-agent") || "Unknown").slice(0, 256);
  const browser = parseBrowser(userAgent);
  const os = parseOs(userAgent);
  // Rely on Express req.ip (governed by trust proxy) rather than spoofable raw X-Forwarded-For headers
  const ipAddress = normalizeIp(req.ip || req.socket?.remoteAddress);
  const approximateLocation = deriveApproximateLocation(req, ipAddress);

  const clientDeviceId = (req.get("x-device-id") || "").trim().slice(0, 128);
  const fingerprintSignal = clientDeviceId || userAgent;
  const fingerprintHash = crypto
    .createHash("sha256")
    .update(`${fingerprintSignal}|${browser}|${os}`)
    .digest("hex");

  const fallbackName =
    browser === "Unknown" && os === "Unknown" ? "Unrecognized Client" : `${browser} on ${os}`;
  const cleanedCustomName = typeof customDeviceName === "string" ? customDeviceName.trim() : "";
  const deviceName = (cleanedCustomName || fallbackName).slice(0, 100);

  return {
    deviceName,
    browser,
    os,
    ipAddress,
    approximateLocation,
    fingerprintHash,
  };
}
