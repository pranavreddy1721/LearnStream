import { useCallback, useEffect, useState } from "react";

export function useCooldown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const startCooldown = useCallback((seconds = 60) => {
    setSecondsLeft(Math.max(0, Math.ceil(seconds)));
  }, []);

  const syncCooldownFromMessage = useCallback((message, fallbackSeconds = 60) => {
    const match = /wait\s+(\d+)\s+second/i.exec(message || "");
    startCooldown(match ? Number(match[1]) : fallbackSeconds);
  }, [startCooldown]);

  return {
    secondsLeft,
    isCoolingDown: secondsLeft > 0,
    startCooldown,
    syncCooldownFromMessage,
  };
}
