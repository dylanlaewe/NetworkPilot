"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const FIVE_MINUTES = 5 * 60_000;

export function GmailLifecyclePulse({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const running = useRef(false);
  const lastRun = useRef(0);
  const synchronize = useCallback(async () => {
    if (
      !enabled ||
      running.current ||
      document.visibilityState !== "visible" ||
      !navigator.onLine ||
      Date.now() - lastRun.current < FIVE_MINUTES
    ) {
      return;
    }
    running.current = true;
    lastRun.current = Date.now();
    try {
      const response = await fetch("/api/gmail/lifecycle-sync", {
        method: "POST",
        headers: { accept: "application/json" },
      });
      if (response.ok) {
        const result = (await response.json()) as {
          eventsCreated?: number;
          status?: string;
        };
        if ((result.eventsCreated ?? 0) > 0 || result.status === "partial") {
          router.refresh();
        }
      }
    } catch {
      // The persisted sync state owns recovery messaging; the pulse stays quiet.
    } finally {
      running.current = false;
    }
  }, [enabled, router]);

  useEffect(() => {
    void synchronize();
    const interval = window.setInterval(() => void synchronize(), FIVE_MINUTES);
    const resume = () => void synchronize();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
    };
  }, [synchronize]);

  return null;
}
