import { useEffect, useState } from "react";

export type SessionDetails = {
  id: string;
  title: string;
  date: string;
  durationMinutes?: number;
  timeZone?: string;
  meetLink?: string | null;
  recordingUrl?: string | null;
  cohortId?: string;
  moduleId?: string;
  courseName?: string;
  cohortName?: string;
};

export type CalendarEvent = SessionDetails & (
  { type: "class" } | { type: "evaluation"; weight?: number; isPublished?: boolean }
);

export { CAMPUS_TIME_ZONE } from "@/lib/course-date";

export function useSessionClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 15_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  return now;
}

export function sessionStatus(session: SessionDetails, now: number) {
  const start = new Date(session.date).getTime();
  if (now < start) return "scheduled";
  return now < start + (session.durationMinutes ?? 60) * 60_000 ? "running" : "ended";
}

export function upcomingSessions(sessions: SessionDetails[], now: number) {
  return sessions.filter((session) => sessionStatus(session, now) !== "ended")
    .sort((first, second) => Date.parse(first.date) - Date.parse(second.date));
}

export function sessionManagerHref(session: SessionDetails, action?: "attendance" | "recording") {
  if (!session.cohortId || !session.moduleId) return undefined;
  const params = new URLSearchParams({ module: session.moduleId, session: session.id });
  if (action) params.set(action, "1");
  else if (!session.meetLink) params.set("editLink", "1");
  return `/dashboard/classes/${session.cohortId}?${params}#session-${session.id}`;
}
