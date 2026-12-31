// Keep the app shell up to date. The previous version cached `/` first and
// could keep an old landing page after a deployment or visual update.
const CACHE_NAME = "valtekia-static-v9";
const STATIC_ASSETS = ["/branding/valtekia-icon-180.png", "/branding/valtekia-icon-192.png", "/branding/valtekia-icon-512.png", "/branding/valtekia-maskable.png", "/offline"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith("academia-static-") ||
                  key.startsWith("valtekia-static-")) &&
                key !== CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    new URL(request.url).origin !== self.location.origin
  )
    return;

  // HTML is the source of truth for the current Next.js build. Always try
  // the network first for navigations so a reload cannot resurrect an old
  // page shell from the service-worker cache.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => response)
        .catch(() => caches.match("/offline")),
    );
    return;
  }

  // Solo estas rutas públicas usan la caché compartida entre cuentas.
  // Las imágenes privadas, respuestas de API y datos de Next.js usan la red.
  // Los archivos compilados ya tienen caché HTTP por su nombre con hash.
  const url = new URL(request.url);
  if (!STATIC_ASSETS.includes(url.pathname) || url.search) return;
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request)),
  );
});

self.addEventListener("push", (event) => {
  let alert = {};
  try {
    alert = event.data?.json() ?? {};
  } catch {
    // Show the generic campus alert if the payload cannot be read.
  }
  event.waitUntil(self.registration.showNotification(
    typeof alert?.title === "string" ? alert.title : "Nuevo aviso de VALTEKIA ACADEMY",
    {
      body: "Abre el campus para ver el detalle.",
      icon: "/branding/valtekia-icon-192.png",
      tag: typeof alert?.tag === "string" ? alert.tag : undefined,
      data: { url: alert?.url },
    },
  ));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = event.notification.data?.url;
  const fallback = new URL("/dashboard/notifications", self.location.origin);
  const requested = typeof raw === "string" && raw.startsWith("/dashboard/") && !raw.includes("\\")
    ? new URL(raw, self.location.origin)
    : fallback;
  const target = requested.origin === self.location.origin ? requested : fallback;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const samePage = windows.find((windowClient) => windowClient.url === target.href);
    if (samePage) return samePage.focus();
    const sameOriginWindow = windows.find((windowClient) => {
      try {
        return new URL(windowClient.url).origin === self.location.origin;
      } catch {
        return false;
      }
    });
    if (sameOriginWindow && "navigate" in sameOriginWindow) {
      await sameOriginWindow.navigate(target.href);
      return sameOriginWindow.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});
