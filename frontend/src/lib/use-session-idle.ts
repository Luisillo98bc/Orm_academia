"use client";

import { useEffect } from "react";
import { ApiError, fetchApi } from "@/lib/api";

type SessionActivity = { idleExpiresAt: string | null; serverTime: string };
const ACTIVITY_INTERVAL_MS = 5_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel"] as const;

export function useSessionIdle(userId: string | undefined, endSession: () => void) {
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let deadline: number | null = null;
    let idleTimer: number | undefined;
    let activityTimer: number | undefined;
    let nextActivityAt = 0;
    let revision = 0;

    async function sync(recordActivity: boolean) {
      const current = ++revision;
      const request = new AbortController();
      const abortRequest = () => request.abort();
      const timeout = window.setTimeout(abortRequest, 5_000);
      controller.signal.addEventListener("abort", abortRequest, { once: true });
      try {
        const status: SessionActivity = await fetchApi("/auth/activity", {
          method: recordActivity ? "POST" : "GET",
          signal: request.signal,
        });
        if (controller.signal.aborted || current !== revision) return;
        window.clearTimeout(idleTimer);
        if (!status.idleExpiresAt) return;
        const remaining = Date.parse(status.idleExpiresAt) - Date.parse(status.serverTime);
        if (!Number.isFinite(remaining)) return;
        if (remaining <= 0) {
          endSession();
          return;
        }
        deadline = Date.now() + remaining;
        idleTimer = window.setTimeout(() => void sync(false), remaining + 100);
      } catch (error) {
        if (controller.signal.aborted || current !== revision) return;
        if ((error instanceof ApiError && error.status === 401) || (deadline !== null && Date.now() >= deadline)) {
          endSession();
        }
      } finally {
        window.clearTimeout(timeout);
        controller.signal.removeEventListener("abort", abortRequest);
      }
    }

    function onActivity(event: Event) {
      if (!event.isTrusted || document.hidden || activityTimer !== undefined) return;
      activityTimer = window.setTimeout(() => {
        activityTimer = undefined;
        if (document.hidden) return;
        nextActivityAt = Date.now() + ACTIVITY_INTERVAL_MS;
        void sync(true);
      }, Math.max(0, nextActivityAt - Date.now()));
    }

    function onVisibilityChange() {
      if (!document.hidden) void sync(false);
    }

    void sync(false);
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, onActivity, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      window.clearTimeout(idleTimer);
      window.clearTimeout(activityTimer);
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity, true);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [userId, endSession]);
}
