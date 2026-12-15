export const DATA_CHANGED_EVENT = "academy:data-changed";
export const BRANDING_CHANGED_EVENT = "academy:branding-changed";
export const USER_CHANGED_EVENT = "academy:user-changed";

const SYNC_CHANNEL_NAME = "academy:live-sync";
const SYNC_STAMP_PREFIX = "academy:sync-stamp:";
const CATALOG_CACHE_PREFIX = "academy:public-catalog:";

let channel: BroadcastChannel | null = null;
let lastBroadcastId = "";

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!channel) {
    try {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return channel;
}

export function resolveAffectedScopes(endpoint?: string): string[] {
  if (!endpoint) return ["settings", "courses", "cohorts", "stats"];
  const clean = endpoint.split("?")[0].toLowerCase();
  const scopes = new Set<string>();
  if (clean.includes("/settings")) scopes.add("settings");
  if (clean.includes("/academic") || clean.includes("/courses") || clean.includes("/cohorts") || clean.includes("/syllabus")) {
    scopes.add("courses");
    scopes.add("cohorts");
    scopes.add("stats");
  }
  if (clean.includes("/enroll") || clean.includes("/payments") || clean.includes("/certificates")) {
    scopes.add("cohorts");
    scopes.add("stats");
  }
  if (clean.includes("/users") || clean.includes("/communication") || clean.includes("/prospects")) {
    scopes.add("stats");
  }
  if (scopes.size === 0) {
    scopes.add("courses");
    scopes.add("cohorts");
    scopes.add("stats");
  }
  return Array.from(scopes);
}

export function getScopeSyncStamp(scope: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(`${SYNC_STAMP_PREFIX}${scope}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function clearStoredCatalogScopes(scopes: string[]) {
  if (typeof window === "undefined") return;
  for (const scope of scopes) {
    try {
      window.sessionStorage.removeItem(`${CATALOG_CACHE_PREFIX}${scope}`);
    } catch {
      // Ignore storage access errors in private browsing.
    }
  }
}

export function shouldBroadcastMutation(method?: string, endpoint?: string): boolean {
  const normalizedMethod = (method || "GET").toUpperCase();
  if (normalizedMethod === "GET" || normalizedMethod === "HEAD" || normalizedMethod === "OPTIONS") {
    return false;
  }
  const clean = (endpoint || "").split("?")[0].toLowerCase();
  // Session activity and passive analytics do not change dashboard data.
  if (
    clean.startsWith("/analytics") ||
    clean.startsWith("/auth/refresh") ||
    clean.startsWith("/auth/session") ||
    clean === "/auth/activity" ||
    /^\/academic\/cohorts\/[^/]+\/classroom-access$/.test(clean)
  ) {
    return false;
  }
  return true;
}

export function notifyDataChanged(endpoint?: string) {
  if (typeof window === "undefined") return;
  const clean = (endpoint || "").split("?")[0].toLowerCase();
  const scopes = resolveAffectedScopes(clean);
  const stamp = Date.now();
  const broadcastId = `${stamp}-${Math.random().toString(36).slice(2, 8)}`;
  lastBroadcastId = broadcastId;

  clearStoredCatalogScopes(scopes);
  try {
    for (const scope of scopes) {
      window.localStorage.setItem(`${SYNC_STAMP_PREFIX}${scope}`, String(stamp));
    }
    window.localStorage.setItem(`${SYNC_STAMP_PREFIX}all`, String(stamp));
  } catch {
    // Ignore localStorage quota/restrictions.
  }

  const detail = { endpoint: clean, scopes, stamp };
  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail }));
  if (scopes.includes("settings")) {
    window.dispatchEvent(new Event(BRANDING_CHANGED_EVENT));
  }
  if (clean.startsWith("/users/me")) {
    window.dispatchEvent(new Event(USER_CHANGED_EVENT));
  }

  try {
    getChannel()?.postMessage({ ...detail, broadcastId });
  } catch {
    // Ignore channel errors on teardown.
  }
}

let mutationBridgeRegistered = false;
if (typeof window !== "undefined" && !mutationBridgeRegistered) {
  mutationBridgeRegistered = true;
  window.addEventListener("academy:api-mutation", (event: Event) => {
    const custom = event as CustomEvent<{ method?: string; endpoint?: string }>;
    if (shouldBroadcastMutation(custom.detail?.method, custom.detail?.endpoint)) {
      notifyDataChanged(custom.detail?.endpoint);
    }
  });
}

export interface LiveSyncSubscriptionOptions {
  scopes?: string[];
  includeVisibility?: boolean;
  includeBranding?: boolean;
  debounceMs?: number;
}

export function subscribeLiveSync(
  onSync: (detail?: { endpoint?: string; scopes?: string[] }) => void,
  options: LiveSyncSubscriptionOptions = {},
): () => void {
  if (typeof window === "undefined") return () => {};
  const { scopes, includeVisibility = true, includeBranding = false, debounceMs = 60 } = options;
  let timer: number | undefined;

  const schedule = (detail?: { endpoint?: string; scopes?: string[] }) => {
    if (
      scopes?.length &&
      detail?.scopes?.length &&
      !detail.scopes.some((s) => scopes.includes(s))
    ) {
      return;
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => onSync(detail), debounceMs);
  };

  const handleCustom = (event: Event) => {
    const custom = event as CustomEvent<{ endpoint?: string; scopes?: string[] }>;
    schedule(custom.detail);
  };

  const handleBranding = () => schedule({ scopes: ["settings"] });

  const handleVisibility = () => {
    if (document.visibilityState === "visible") {
      schedule();
    }
  };

  const handleOnline = () => schedule();

  const handleStorage = (event: StorageEvent) => {
    if (!event.key?.startsWith(SYNC_STAMP_PREFIX)) return;
    const scope = event.key.slice(SYNC_STAMP_PREFIX.length);
    if (scope === "all") {
      schedule();
      return;
    }
    clearStoredCatalogScopes([scope]);
    schedule({ scopes: [scope] });
  };

  const bc = getChannel();
  const handleChannel = (event: MessageEvent<{ endpoint?: string; scopes?: string[]; broadcastId?: string }>) => {
    const payload = event.data;
    if (!payload || payload.broadcastId === lastBroadcastId) return;
    if (payload.scopes?.length) {
      clearStoredCatalogScopes(payload.scopes);
    }
    schedule({ endpoint: payload.endpoint, scopes: payload.scopes });
    if (payload.scopes?.includes("settings")) {
      window.dispatchEvent(new Event(BRANDING_CHANGED_EVENT));
    }
  };

  window.addEventListener(DATA_CHANGED_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);
  window.addEventListener("online", handleOnline);
  if (includeBranding) {
    window.addEventListener(BRANDING_CHANGED_EVENT, handleBranding);
  }
  if (includeVisibility) {
    document.addEventListener("visibilitychange", handleVisibility);
  }
  bc?.addEventListener("message", handleChannel);

  return () => {
    window.clearTimeout(timer);
    window.removeEventListener(DATA_CHANGED_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("online", handleOnline);
    if (includeBranding) {
      window.removeEventListener(BRANDING_CHANGED_EVENT, handleBranding);
    }
    if (includeVisibility) {
      document.removeEventListener("visibilitychange", handleVisibility);
    }
    bc?.removeEventListener("message", handleChannel);
  };
}
