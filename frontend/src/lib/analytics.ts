import { API_URL } from "@/lib/api";
import { getConsent, hasAnalyticsConsent } from "@/lib/consent";

export type ConversionEvent =
  | "LANDING_VIEW"
  | "PROGRAM_VIEW"
  | "WHATSAPP_CLICK"
  | "REGISTRATION_STARTED"
  | "CHECKOUT_STARTED"
  | "PAYMENT_METHOD_SELECTED"
  | "CHECKOUT_CREATED"
  | "VOUCHER_SUBMITTED"
  | "PAYMENT_COMPLETED"
  | "CHECKOUT_FAILED";

const SESSION_KEY = "academy_analytics_session";
const TAB_SESSION_KEY = "academy_visit_tab";
const LANDING_DEDUPE_KEY = "academy_landing_tracked";

export function getAnalyticsSessionId() {
  if (typeof window === "undefined") return "";
  if (hasAnalyticsConsent()) {
    let sessionId = window.localStorage.getItem(SESSION_KEY);
    if (!sessionId) {
      sessionId = window.sessionStorage.getItem(TAB_SESSION_KEY) || window.crypto.randomUUID().replaceAll("-", "");
      window.localStorage.setItem(SESSION_KEY, sessionId);
    }
    return sessionId;
  }
  let tabId = window.sessionStorage.getItem(TAB_SESSION_KEY);
  if (!tabId) {
    tabId = window.crypto.randomUUID().replaceAll("-", "");
    window.sessionStorage.setItem(TAB_SESSION_KEY, tabId);
  }
  return tabId;
}

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export function trackConversion(
  event: ConversionEvent,
  data: { cohortId?: string; paymentId?: string; metadata?: Record<string, unknown> } = {},
) {
  if (typeof window === "undefined") return;
  // Respect explicit user opt-out ("Solo necesarias"); otherwise record cookieless first-party metrics
  if (getConsent()?.choice === "necessary") return;

  if (event === "LANDING_VIEW") {
    const pathKey = `${LANDING_DEDUPE_KEY}:${window.location.pathname}`;
    if (window.sessionStorage.getItem(pathKey)) return;
    window.sessionStorage.setItem(pathKey, "1");
  }

  // Third-party Google Analytics remains strictly gated by explicit analytics consent
  if (hasAnalyticsConsent() && typeof window.gtag === "function") {
    window.gtag("event", event.toLowerCase(), {
      cohort_id: data.cohortId,
      payment_id: data.paymentId,
      page_path: `${window.location.pathname}${window.location.search}`,
      ...(data.metadata || {}),
    });
  }

  const body = JSON.stringify({
    event,
    sessionId: getAnalyticsSessionId(),
    path: `${window.location.pathname}${window.location.search}`,
    ...data,
  });

  if (navigator.sendBeacon) {
    navigator.sendBeacon(`${API_URL}/analytics/events`, new Blob([body], { type: "application/json" }));
    return;
  }

  void fetch(`${API_URL}/analytics/events`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  });
}
