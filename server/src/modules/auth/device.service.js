import mongoose from "mongoose";
import { LoginHistory } from "../../models/loginHistory.model.js";
import { TrustedDevice } from "../../models/trustedDevice.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { resolveEffectiveSubscription } from "../subscriptions/subscription.service.js";

const deviceLocksByUser = new Map();

async function withUserDeviceLock(userId, task) {
  const key = userId.toString();
  const previous = deviceLocksByUser.get(key) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  deviceLocksByUser.set(key, next);
  try {
    return await next;
  } finally {
    if (deviceLocksByUser.get(key) === next) {
      deviceLocksByUser.delete(key);
    }
  }
}

export async function recordLoginEvent({
  userId,
  status,
  isNewDevice = false,
  failureReason = null,
  device,
}) {
  return LoginHistory.create({
    userId,
    status,
    isNewDevice,
    failureReason,
    ipAddress: device?.ipAddress || "Unknown",
    approximateLocation: device?.approximateLocation || "Unavailable",
    deviceName: device?.deviceName || "Unknown",
    browser: device?.browser || "Unknown",
    os: device?.os || "Unknown",
  });
}

export async function findActiveTrustedDevice(userId, fingerprintHash) {
  return TrustedDevice.findOne({
    userId,
    fingerprintHash,
    revokedAt: null,
  });
}

export async function touchTrustedDevice(deviceDoc, deviceInfo) {
  deviceDoc.lastUsedAt = new Date();
  deviceDoc.ipAddress = deviceInfo.ipAddress;
  deviceDoc.approximateLocation = deviceInfo.approximateLocation;
  await deviceDoc.save();
  return deviceDoc;
}

export async function upsertTrustedDevice(userId, deviceInfo) {
  return withUserDeviceLock(userId, async () => {
    const existingActive = await TrustedDevice.findOne({
      userId,
      fingerprintHash: deviceInfo.fingerprintHash,
      revokedAt: null,
    });

    if (existingActive) {
      existingActive.deviceName = deviceInfo.deviceName;
      existingActive.browser = deviceInfo.browser;
      existingActive.os = deviceInfo.os;
      existingActive.ipAddress = deviceInfo.ipAddress;
      existingActive.approximateLocation = deviceInfo.approximateLocation;
      existingActive.lastUsedAt = new Date();
      await existingActive.save();
      return existingActive;
    }

    const effectiveSub = await resolveEffectiveSubscription(userId);
    const maxTrustedDevices = effectiveSub.plan?.limits?.maxTrustedDevices ?? 1;
    const planName = effectiveSub.plan?.name || effectiveSub.planCode || "Free";

    const activeCount = await TrustedDevice.countDocuments({
      userId,
      revokedAt: null,
    });

    if (activeCount >= maxTrustedDevices) {
      throw new ApiError(
        403,
        `Trusted device limit (${maxTrustedDevices}) reached for your ${planName} plan. Remove an existing trusted device in Security settings or upgrade your plan.`
      );
    }

    const upserted = await TrustedDevice.findOneAndUpdate(
      {
        userId,
        fingerprintHash: deviceInfo.fingerprintHash,
      },
      {
        $set: {
          deviceName: deviceInfo.deviceName,
          browser: deviceInfo.browser,
          os: deviceInfo.os,
          ipAddress: deviceInfo.ipAddress,
          approximateLocation: deviceInfo.approximateLocation,
          lastUsedAt: new Date(),
          revokedAt: null,
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        setDefaultsOnInsert: true,
      }
    );

    const activeDevices = await TrustedDevice.find({ userId, revokedAt: null })
      .sort({ updatedAt: 1, _id: 1 })
      .select("_id");

    const deviceRank = activeDevices.findIndex(
      (item) => item._id.toString() === upserted._id.toString()
    );
    if (deviceRank === -1 || deviceRank >= maxTrustedDevices) {
      await TrustedDevice.updateOne(
        { _id: upserted._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      throw new ApiError(
        403,
        `Trusted device limit (${maxTrustedDevices}) reached for your ${planName} plan. Remove an existing trusted device in Security settings or upgrade your plan.`
      );
    }

    return upserted;
  });
}

export async function listTrustedDevices(userId, currentFingerprintHash) {
  const devices = await TrustedDevice.find({
    userId,
    revokedAt: null,
  })
    .select("+fingerprintHash")
    .sort({ lastUsedAt: -1 });

  return devices.map((device) => ({
    ...device.toJSON(),
    isCurrentDevice: device.fingerprintHash === currentFingerprintHash,
  }));
}

export async function revokeTrustedDevice(userId, deviceId) {
  if (!mongoose.isValidObjectId(deviceId)) {
    throw new ApiError(400, "Invalid device ID");
  }

  const revoked = await TrustedDevice.findOneAndUpdate(
    {
      _id: deviceId,
      userId,
      revokedAt: null,
    },
    {
      $set: { revokedAt: new Date() },
    },
    { returnDocument: "after" }
  );

  if (!revoked) {
    throw new ApiError(404, "Trusted device not found");
  }

  return revoked.toJSON();
}

export async function revokeAllTrustedDevices(userId) {
  const result = await TrustedDevice.updateMany(
    {
      userId,
      revokedAt: null,
    },
    {
      $set: { revokedAt: new Date() },
    }
  );

  return { revokedCount: result.modifiedCount };
}

export async function getRecentLoginHistory(userId, limitParam) {
  const parsedLimit = Number(limitParam);
  const limit =
    Number.isInteger(parsedLimit) && parsedLimit >= 1 ? Math.min(parsedLimit, 50) : 20;

  return LoginHistory.find({ userId }).sort({ createdAt: -1 }).limit(limit);
}
