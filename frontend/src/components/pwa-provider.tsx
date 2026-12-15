"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PwaContext = createContext<{
  installed: boolean;
  installPrompt: InstallPromptEvent | null;
  clearInstallPrompt: () => void;
} | null>(null);

export function usePwa() {
  const context = useContext(PwaContext);
  if (!context) throw new Error("PwaProvider is missing");
  return context;
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const checkInstalled = () => {
      const ios = navigator as Navigator & { standalone?: boolean };
      setInstalled(standalone.matches || ios.standalone === true);
    };
    const offerInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const installedApp = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    checkInstalled();
    standalone.addEventListener("change", checkInstalled);
    window.addEventListener("beforeinstallprompt", offerInstall);
    window.addEventListener("appinstalled", installedApp);
    return () => {
      standalone.removeEventListener("change", checkInstalled);
      window.removeEventListener("beforeinstallprompt", offerInstall);
      window.removeEventListener("appinstalled", installedApp);
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker.getRegistrations().then((registrations) => {
        void Promise.all(registrations.map((registration) => registration.unregister()));
      });
      void caches?.keys().then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("academia-static-")).map((key) => caches.delete(key))),
      );
      return;
    }

    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => registration.update())
      .catch(() => undefined);
  }, []);
  return (
    <PwaContext.Provider value={{ installed, installPrompt, clearInstallPrompt: () => setInstallPrompt(null) }}>
      {children}
    </PwaContext.Provider>
  );
}
