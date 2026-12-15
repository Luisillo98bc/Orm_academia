import { fetchApi } from "@/lib/api";
import { clearStoredCatalogScopes, getScopeSyncStamp } from "@/lib/live-sync";

const CATALOG_TTL_MS = 30 * 1000;
const PREFIX = "academy:public-catalog:";
const inFlight = new Map<string, Promise<unknown>>();

type CacheEntry<T> = { value: T; expiresAt: number; storedAt?: number };

function readCache<T>(key: string): CacheEntry<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (!entry || entry.expiresAt <= Date.now()) return null;
    const globalStamp = getScopeSyncStamp(key);
    if (globalStamp > 0 && (!entry.storedAt || entry.storedAt < globalStamp)) {
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, value: T) {
  if (typeof window === "undefined") return;
  const now = Date.now();
  try {
    window.sessionStorage.setItem(
      `${PREFIX}${key}`,
      JSON.stringify({ value, storedAt: now, expiresAt: now + CATALOG_TTL_MS }),
    );
  } catch {
    // Storage may be unavailable in private browsing; the API remains the source of truth.
  }
}

export function invalidateCatalogCache(key: string) {
  inFlight.delete(key);
  clearStoredCatalogScopes([key]);
}

export async function fetchCatalogApi<T>(
  endpoint: string,
  key = endpoint,
  options?: { force?: boolean },
): Promise<T> {
  if (!options?.force) {
    const cached = readCache<T>(key);
    if (cached) return cached.value;
  } else {
    invalidateCatalogCache(key);
  }

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const requestPromise: Promise<T> = fetchApi(endpoint)
    .then((value: T) => {
      if (inFlight.get(key) === requestPromise) writeCache(key, value);
      return value;
    })
    .catch((error: unknown) => {
      const stale = typeof window !== "undefined" ? window.sessionStorage.getItem(`${PREFIX}${key}`) : null;
      if (stale) {
        try {
          return (JSON.parse(stale) as CacheEntry<T>).value;
        } catch {
          /* ignore malformed cache */
        }
      }
      throw error;
    })
    .finally(() => {
      if (inFlight.get(key) === requestPromise) inFlight.delete(key);
    });

  inFlight.set(key, requestPromise);
  return requestPromise;
}
