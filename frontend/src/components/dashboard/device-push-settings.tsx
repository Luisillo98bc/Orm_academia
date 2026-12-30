"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { devicePushEndpoint, disableDevicePush, getDeviceSubscription, supportsDevicePush } from "@/lib/device-push";
import { usePwa } from "@/components/pwa-provider";

function applicationKey(publicKey: string) {
  const padded = publicKey.padEnd(Math.ceil(publicKey.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
}

export function DevicePushSettings({ campusEnabled }: { campusEnabled: boolean | null }) {
  const { installed, installPrompt, clearInstallPrompt } = usePwa();
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [active, setActive] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void Promise.all([
      fetchApi(devicePushEndpoint),
      getDeviceSubscription().catch(() => null),
    ]).then(async ([config, subscription]) => {
      if (!current) return;
      setAvailable(Boolean(config?.publicKey));
      if (!config?.publicKey || !subscription || Notification.permission !== "granted") return;
      const result: { active: boolean } = await fetchApi(`${devicePushEndpoint}/subscription/status`, {
        method: "POST",
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      if (current) setActive(result.active);
    }).catch(() => { if (current) setAvailable(false); });
    return () => { current = false; };
  }, []);

  async function install() {
    if (!installPrompt) {
      setShowInstallHelp((visible) => !visible);
      return;
    }
    clearInstallPrompt();
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      setShowInstallHelp(true);
    }
  }

  async function activate() {
    if (!supportsDevicePush()) return;
    setWorking(true);
    setError("");
    setMessage("");
    let created: PushSubscription | undefined;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Permite las notificaciones desde los ajustes del navegador o del dispositivo.");
      const config: { publicKey: string | null } = await fetchApi(devicePushEndpoint);
      const registration = await navigator.serviceWorker.getRegistration();
      if (!config.publicKey || !registration?.active) throw new Error("Recarga el campus e intenta activar los avisos otra vez.");
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        created = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(config.publicKey) });
        subscription = created;
      }
      const keys = subscription.toJSON().keys;
      await fetchApi(`${devicePushEndpoint}/subscription`, {
        method: "POST",
        body: JSON.stringify({ endpoint: subscription.endpoint, p256dh: keys?.p256dh, auth: keys?.auth }),
      });
      setActive(true);
      setMessage("Avisos activados en este dispositivo.");
    } catch (failure) {
      await created?.unsubscribe().catch(() => undefined);
      setError(getErrorMessage(failure, "No se pudieron activar los avisos."));
    } finally {
      setWorking(false);
    }
  }

  async function sendTest() {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const subscription = await getDeviceSubscription();
      if (!subscription) throw new Error("Activa primero los avisos en este dispositivo.");
      setMessage("La prueba se enviará en unos segundos. Puedes bloquear ahora la pantalla.");
      const result: { accepted: boolean } = await fetchApi(`${devicePushEndpoint}/test`, {
        method: "POST",
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      if (!result.accepted) throw new Error("El servicio de avisos no aceptó la prueba. Vuelve a activar este dispositivo.");
      setMessage("Prueba enviada. Revisa el centro de notificaciones del dispositivo.");
    } catch (failure) {
      setMessage("");
      setError(getErrorMessage(failure, "No se pudo enviar el aviso de prueba."));
    } finally {
      setWorking(false);
    }
  }

  return (
    <section aria-labelledby="device-alerts-title" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 id="device-alerts-title" className="text-lg font-semibold">Avisos en este dispositivo</h2>
      <p className="text-sm text-muted-foreground">Recibe avisos aunque cierres la pestaña o venza la sesión. Los detalles se consultan al ingresar al campus.</p>
      {!installed && (
        <div className="space-y-2">
          <Button size="sm" variant="outline" onClick={() => void install()}>Instalar VALTEKIA ACADEMY</Button>
          {showInstallHelp && (
            <div className="space-y-1 text-sm text-muted-foreground" role="status">
              <p><strong>iPhone:</strong> abre Safari, toca Compartir, Añadir a pantalla de inicio y abre la academia desde su ícono.</p>
              <p><strong>Android:</strong> abre el menú de Chrome y elige Instalar aplicación o Añadir a pantalla principal.</p>
            </div>
          )}
        </div>
      )}
      {campusEnabled === false && <p className="text-sm text-muted-foreground">Activa y guarda los avisos del campus para recibir los avisos habituales.</p>}
      {available === false && <p className="text-sm text-muted-foreground">El servicio de avisos de dispositivo aún no está disponible.</p>}
      {available && !supportsDevicePush() && <p className="text-sm text-muted-foreground">Este navegador no ofrece avisos en esta vista.</p>}
      {available && supportsDevicePush() && (
        <div className="flex flex-wrap gap-2">
          {active ? <>
            <Button size="sm" variant="outline" disabled={working} onClick={() => void sendTest()}>Probar con la pantalla bloqueada</Button>
            <Button size="sm" variant="ghost" disabled={working} onClick={async () => {
              setWorking(true);
              setMessage("");
              setError("");
              try {
                await disableDevicePush();
                setActive(false);
                setMessage("Avisos desactivados en este dispositivo.");
              } catch (failure) {
                setError(getErrorMessage(failure, "No se pudieron desactivar los avisos."));
              } finally {
                setWorking(false);
              }
            }}>Desactivar aquí</Button>
          </> : <Button size="sm" disabled={working} onClick={() => void activate()}>Activar avisos aquí</Button>}
        </div>
      )}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
