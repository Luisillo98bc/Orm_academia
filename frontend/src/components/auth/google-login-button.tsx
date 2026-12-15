"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface GoogleIdentity {
  initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

const googleScriptUrl = "https://accounts.google.com/gsi/client";
let googleScript: Promise<GoogleIdentity> | undefined;

function loadGoogleIdentity() {
  const identity = window.google?.accounts?.id;
  if (identity) return Promise.resolve(identity);
  if (googleScript) return googleScript;

  const script = document.createElement("script");
  const pending = new Promise<GoogleIdentity>((resolve, reject) => {
    const timer = window.setTimeout(fail, 8000);
    function fail() {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("Google Identity Services no está disponible"));
    }
    script.async = true;
    script.src = googleScriptUrl;
    script.onerror = fail;
    script.onload = () => {
      const api = window.google?.accounts?.id;
      if (!api) {
        fail();
        return;
      }
      window.clearTimeout(timer);
      resolve(api);
    };
    document.head.appendChild(script);
  });
  googleScript = pending.catch((error: unknown) => {
    googleScript = undefined;
    throw error;
  });
  return googleScript;
}

interface GoogleLoginButtonProps {
  onCredential: (credential: string) => Promise<void>;
  disabled?: boolean;
}

export function GoogleLoginButton({ onCredential, disabled = false }: GoogleLoginButtonProps) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const buttonTheme = resolvedTheme === "dark" ? "filled_black" : "outline";
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  const receiveCredential = useEffectEvent((credential: string) => {
    if (!disabled && credential) void onCredential(credential);
  });

  useEffect(() => {
    const host = buttonRef.current;
    if (!clientId || !host) return;
    let active = true;
    let renderTimeout: number | undefined;
    const observer = new MutationObserver(showButton);
    function showButton() {
      if (!active || !host?.querySelector("iframe, button, [role='button']")) return;
      window.clearTimeout(renderTimeout);
      observer.disconnect();
      setStatus("ready");
    }

    loadGoogleIdentity()
      .then((api) => {
        if (!active) return;
        api.initialize({
          client_id: clientId,
          callback: ({ credential }) => { if (active) receiveCredential(credential); },
        });
        observer.observe(host, { childList: true, subtree: true });
        renderTimeout = window.setTimeout(() => {
          if (active) setStatus("unavailable");
          observer.disconnect();
        }, 6000);
        api.renderButton(host, {
          theme: buttonTheme,
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "left",
          locale: "es",
          width: Math.min(360, host.clientWidth || 260),
        });
        showButton();
      })
      .catch(() => {
        if (active) setStatus("unavailable");
      });

    return () => {
      active = false;
      window.clearTimeout(renderTimeout);
      observer.disconnect();
      host.replaceChildren();
    };
  }, [attempt, buttonTheme, clientId]);

  if (!clientId) {
    return <p className="text-center text-sm text-muted-foreground">Usa tu correo y contraseña para ingresar.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <div ref={buttonRef} className={`flex justify-center ${status === "ready" ? "min-h-10" : "h-0 overflow-hidden"} ${disabled ? "pointer-events-none opacity-60" : ""}`} inert={disabled || status !== "ready"} />
        {status === "loading" && <p role="status" className="flex min-h-10 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Cargando acceso con Google…</p>}
      </div>
      {status === "ready" && <p className="text-center text-xs leading-5 text-muted-foreground">Si es tu primera vez, crearemos tu cuenta de estudiante con Google.</p>}
      {status === "unavailable" && (
        <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-center">
          <p role="status" className="text-sm text-muted-foreground">Google no pudo cargar. Puedes reintentar o ingresar con tu correo y contraseña.</p>
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => { setStatus("loading"); setAttempt((previous) => previous + 1); }}>Reintentar acceso con Google</Button>
        </div>
      )}
    </div>
  );
}
