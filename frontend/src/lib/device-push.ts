import { fetchApi } from "@/lib/api";

export const devicePushEndpoint = "/communication/device-push";

export function supportsDevicePush() {
  return typeof window !== "undefined" &&
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function getDeviceSubscription() {
  if (!supportsDevicePush()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription() ?? null;
}

export async function disableDevicePush() {
  const subscription = await getDeviceSubscription();
  if (!subscription) return;
  const results = await Promise.allSettled([
    fetchApi(`${devicePushEndpoint}/subscription`, {
      method: "DELETE",
      body: JSON.stringify({ endpoint: subscription.endpoint }),
      signal: AbortSignal.timeout(4000),
    }),
    subscription.unsubscribe(),
  ]);
  const [server, browser] = results;
  if (server.status === "rejected" && (browser.status === "rejected" || !browser.value)) {
    throw new Error("No se pudieron desactivar los avisos en este dispositivo.");
  }
}
