"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CONSENT_EVENT, getConsent, saveConsent, type ConsentChoice } from "@/lib/consent";

export function PrivacyConsentBanner() {
  const pathname = usePathname();
  const publicCatalog = pathname === "/" || pathname === "/cursos" || pathname?.startsWith("/programas/") || pathname?.startsWith("/cohorts/");
  const [choice, setChoice] = useState<ConsentChoice | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const firstActionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const refresh = () => setChoice(getConsent()?.choice || null);
    refresh();
    window.addEventListener(CONSENT_EVENT, refresh);
    return () => window.removeEventListener(CONSENT_EVENT, refresh);
  }, []);

  useEffect(() => {
    const banner = bannerRef.current;
    if (!banner || getConsent()) return;
    firstActionRef.current?.focus({ preventScroll: true });
    const measure = () => {
      const styles = getComputedStyle(banner);
      const fixed = styles.position === "fixed";
      const height = banner.getBoundingClientRect().height;
      const inlineHeight = fixed ? 0 : height + parseFloat(styles.marginTop) + parseFloat(styles.marginBottom);
      document.documentElement.style.setProperty("--consent-height", `${fixed ? height : 0}px`);
      document.documentElement.style.setProperty("--inline-consent-height", `${inlineHeight}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(banner);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      document.documentElement.style.removeProperty("--consent-height");
      document.documentElement.style.removeProperty("--inline-consent-height");
    };
  }, [choice, pathname]);

  if (choice || pathname === "/privacy" || pathname === "/terms") return null;

  return (
    <div ref={bannerRef} className={`privacy-consent-banner ${publicCatalog ? "privacy-consent-banner--catalog" : ""} fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 max-h-[min(34rem,calc(100dvh-1.5rem))] overflow-y-auto rounded-2xl border border-border bg-card/95 p-3.5 text-card-foreground shadow-2xl backdrop-blur-md sm:inset-x-auto sm:right-5 sm:max-w-xl sm:p-5`} role="dialog" aria-labelledby="privacy-consent-title" aria-describedby="privacy-consent-description">
      <h2 id="privacy-consent-title" className="text-xs font-semibold sm:text-sm">Tu privacidad importa</h2>
      <p id="privacy-consent-description" className="mt-1 text-[11px] leading-4 text-muted-foreground sm:text-xs sm:leading-5">Usamos cookies necesarias y analítica opcional. Revisa la <Link href="/privacy" className="font-semibold text-foreground underline underline-offset-2">política de privacidad</Link> y <Link href="/terms" className="font-semibold text-foreground underline underline-offset-2">términos</Link>.</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:mt-3 sm:flex sm:flex-wrap sm:justify-end">
        <button ref={firstActionRef} type="button" onClick={() => saveConsent("necessary")} className="min-h-9 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-10">Solo necesarias</button>
        <button type="button" onClick={() => saveConsent("analytics")} className="min-h-9 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-10">Aceptar analítica</button>
      </div>
    </div>
  );
}
