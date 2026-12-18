import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { User } from "../../models/user.model.js";

const PROFANE_TERMS = [
  "fuck",
  "shit",
  "bullshit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "cunt",
  "slut",
  "whore",
  "motherfucker",
];

const PROFANITY_REGEX = new RegExp(`\\b(${PROFANE_TERMS.join("|")})\\b`, "i");
const LINK_REGEX = /(https?:\/\/|www\.)\S+/gi;
const MENTION_REGEX = /(?:^|\s)@([A-Za-z][A-Za-z0-9._-]{1,40}(?:\s+[A-Za-z][A-Za-z0-9._-]{1,30})?)/g;

export const MAX_COMMENT_LINKS = 2;

export function detectProfanity(content) {
  return PROFANITY_REGEX.test(String(content || ""));
}

export function countExternalLinks(content) {
  const matches = String(content || "").match(LINK_REGEX);
  return matches ? matches.length : 0;
}

export function computeNormalizedContentHash(content) {
  const normalized = String(content || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function extractCommentLocation(req, geoProvider = env.geoHeaderProvider) {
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
  return null;
}

export async function extractResolvedMentions(content) {
  const candidates = new Set();
  const text = String(content || "");

  for (const match of text.matchAll(MENTION_REGEX)) {
    const rawCandidate = match[1].trim();
    if (!rawCandidate) continue;
    candidates.add(rawCandidate);
    const firstWord = rawCandidate.split(/\s+/)[0];
    if (firstWord && firstWord !== rawCandidate) {
      candidates.add(firstWord);
    }
  }

  if (candidates.size === 0) {
    return [];
  }

  const candidateList = Array.from(candidates).slice(0, 10);
  const regexes = candidateList.map(
    (name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i")
  );

  const matchedUsers = await User.find({
    isActive: true,
    isEmailVerified: true,
    name: { $in: regexes },
  })
    .select("_id name")
    .limit(10);

  const uniqueById = new Map();
  for (const user of matchedUsers) {
    uniqueById.set(user._id.toString(), {
      userId: user._id,
      name: user.name,
    });
  }

  return Array.from(uniqueById.values());
}
