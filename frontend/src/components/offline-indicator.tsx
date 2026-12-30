"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function OfflineIndicator() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[80] mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning)]/15 px-4 py-3 text-sm font-semibold text-[var(--warning-foreground)] shadow-lg backdrop-blur md:bottom-3">
      <WifiOff className="h-4 w-4" aria-hidden="true" />
      Estás sin conexión. Mostramos el contenido disponible guardado en este dispositivo.
    </div>
  );
}
