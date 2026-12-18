import axios from "axios";
import { Clock, Laptop, RefreshCw, Shield, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert } from "@/components/common/Alert";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Card, CardBody, CardHeader } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Spinner } from "@/components/common/Spinner";
import { extractApiError } from "@/services/api";
import {
  fetchLoginHistory,
  fetchTrustedDevices,
  revokeAllTrustedDevicesRequest,
  revokeTrustedDeviceById,
} from "./auth.api";

const STATUS_VARIANTS = {
  success: "success",
  otp_required: "warning",
  failed: "danger",
  locked: "danger",
};

const STATUS_LABELS = {
  success: "Success",
  otp_required: "OTP Required",
  failed: "Failed",
  locked: "Locked",
};

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export function SecurityDashboardPage() {
  const [devices, setDevices] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [revokingId, setRevokingId] = useState(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetchTrustedDevices(controller.signal),
      fetchLoginHistory(20, controller.signal),
    ])
      .then(([devicesPayload, historyPayload]) => {
        setDevices(devicesPayload.data?.devices || []);
        setHistory(historyPayload.data?.history || []);
        setError("");
      })
      .catch((err) => {
        if (axios.isCancel(err)) {
          return;
        }
        const parsed = extractApiError(err, "Unable to load security details");
        setError(parsed.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [refreshTick]);

  function handleRefresh() {
    setLoading(true);
    setError("");
    setFeedback("");
    setRefreshTick((tick) => tick + 1);
  }

  async function handleRevokeDevice(deviceId) {
    setError("");
    setFeedback("");
    setRevokingId(deviceId);

    try {
      await revokeTrustedDeviceById(deviceId);
      setDevices((prev) => prev.filter((item) => item._id !== deviceId));
      setFeedback("Trusted device removed. Verification will be required on its next sign-in.");
    } catch (err) {
      setError(extractApiError(err, "Unable to remove device").message);
    } finally {
      setRevokingId(null);
    }
  }

  async function handleRevokeAllDevices() {
    setError("");
    setFeedback("");
    setRevokingAll(true);

    try {
      const payload = await revokeAllTrustedDevicesRequest();
      const count = payload.data?.revokedCount ?? 0;
      setDevices([]);
      setConfirmRevokeAll(false);
      setFeedback(
        `Revoked ${count} trusted device${count === 1 ? "" : "s"}. Next logins will require email OTP.`
      );
    } catch (err) {
      setError(extractApiError(err, "Unable to revoke all devices").message);
    } finally {
      setRevokingAll(false);
    }
  }

  return (
    <section className="ls-enter space-y-6">
      <PageHeader
        eyebrow="Account Protection"
        title="Security &amp; Devices"
        icon={Shield}
        description="Manage trusted browsers, revoke recognized devices, and audit recent login activity."
        actions={
          <Button variant="secondary" onClick={handleRefresh} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      {error ? <Alert variant="error">{error}</Alert> : null}
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}

      {loading ? (
        <Card className="flex min-h-[220px] items-center justify-center">
          <Spinner label="Loading trusted devices and login history..." />
        </Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader
              icon={Laptop}
              title={`Trusted Devices (${devices.length})`}
              description="Devices that skipped new-device email OTP on recent logins."
              actions={
                devices.length > 0 ? (
                  confirmRevokeAll ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-rose-700 dark:text-rose-200">
                        Revoke all devices?
                      </span>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={handleRevokeAllDevices}
                        loading={revokingAll}
                      >
                        Confirm Revoke All
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmRevokeAll(false)}
                        disabled={revokingAll}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setConfirmRevokeAll(true)}
                    >
                      Revoke All Devices
                    </Button>
                  )
                ) : null
              }
            />
            <CardBody>
              {devices.length === 0 ? (
                <EmptyState
                  icon={Laptop}
                  title="No trusted devices saved"
                  description="Your next sign-in will send a 6-digit verification code to your email."
                />
              ) : (
                <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {devices.map((device) => (
                    <li
                      key={device._id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {device.deviceName}
                          </span>
                          {device.isCurrentDevice ? (
                            <Badge variant="success" size="sm">
                              Current device
                            </Badge>
                          ) : null}
                        </div>
                        <p className="break-words text-xs text-slate-600 dark:text-slate-400">
                          {device.browser} &middot; {device.os} &middot; Approx. location:{" "}
                          {device.approximateLocation} &middot; IP: {device.ipAddress}
                        </p>
                        <p className="text-xs text-slate-500">
                          Last used: {formatDateTime(device.lastUsedAt)}
                        </p>
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleRevokeDevice(device._id)}
                        loading={revokingId === device._id}
                        disabled={revokingAll}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              icon={Clock}
              title="Recent Login Activity"
              description="Chronological record of sign-in successes, OTP challenges, failed attempts, and lockouts."
            />
            <CardBody>
              {history.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No recent login activity"
                  description="Sign-in attempts and device verification events will appear here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="pb-3 pr-4">Time</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3 pr-4">Device</th>
                        <th className="pb-3 pr-4">IP Address</th>
                        <th className="pb-3">Approx. Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 text-xs text-slate-700 dark:divide-slate-800 dark:text-slate-300">
                      {history.map((entry) => (
                        <tr key={entry._id}>
                          <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="py-3 pr-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={STATUS_VARIANTS[entry.status] || "neutral"} size="sm">
                                {STATUS_LABELS[entry.status] || entry.status}
                              </Badge>
                              {entry.isNewDevice ? (
                                <Badge variant="primary" size="sm">
                                  New device
                                </Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <span className="font-medium text-slate-900 dark:text-slate-200">
                              {entry.deviceName}
                            </span>
                            <span className="block text-slate-500 dark:text-slate-400">
                              {entry.browser} &middot; {entry.os}
                            </span>
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-700 dark:text-slate-300">
                            {entry.ipAddress}
                          </td>
                          <td className="py-3 text-slate-500 dark:text-slate-400">
                            {entry.approximateLocation}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </section>
  );
}
