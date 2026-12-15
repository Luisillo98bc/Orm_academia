"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { usePublicBrand } from "@/components/brand-logo";
import { trackConversion } from "@/lib/analytics";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";

const BUBBLE_DISMISSED_KEY = "academy_whatsapp_bubble_dismissed";

function subscribeDismissed(onChange: () => void) {
  window.addEventListener(BUBBLE_DISMISSED_KEY, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(BUBBLE_DISMISSED_KEY, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readDismissed() {
  try { return sessionStorage.getItem(BUBBLE_DISMISSED_KEY) === "1"; }
  catch { return false; }
}

export function FloatingWhatsApp() {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith("/dashboard");
  const isCohortPage = pathname?.startsWith("/cohorts/");
  const settings = usePublicBrand(!isDashboard && !isCohortPage);
  const storedDismissed = useSyncExternalStore(subscribeDismissed, readDismissed, () => true);
  const [dismissedLocally, setDismissedLocally] = useState(false);
  const [heroVisible, setHeroVisible] = useState(true);
  const bubbleDismissed = storedDismissed || dismissedLocally;

  const isHome = pathname === "/";
  const hasInlineContact = isHome || pathname === "/cursos" || pathname?.startsWith("/programas/");
  const showBubble = isHome && !heroVisible && !bubbleDismissed;

  useEffect(() => {
    if (!isHome) return;
    const hero = document.querySelector(".landing-hero");
    if (!hero) return;
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting));
    observer.observe(hero);
    return () => observer.disconnect();
  }, [isHome]);

  const rawNumber = admissionsWhatsAppNumber(settings?.whatsappNumber);
  if (isDashboard || isCohortPage || !rawNumber) return null;

  const dismissBubble = () => {
    setDismissedLocally(true);
    try {
      sessionStorage.setItem(BUBBLE_DISMISSED_KEY, "1");
      window.dispatchEvent(new Event(BUBBLE_DISMISSED_KEY));
    } catch {
      // ignore storage access issues
    }
  };

  const academyName = settings?.academyName || "la academia";
  const href = `https://wa.me/${rawNumber}?text=${encodeURIComponent(
    `Hola, quisiera recibir orientación sobre los programas y matrículas de ${academyName}.`,
  )}`;

  return (
    <div
      className={`floating-whatsapp fixed right-4 z-40 flex-col items-end gap-2.5 print:hidden sm:right-6 ${
        hasInlineContact ? (isHome && heroVisible ? "hidden" : "hidden md:flex") : "flex"
      }`}
    >
      {showBubble && (
        <div className="hidden max-w-[250px] items-start gap-2 rounded-2xl border border-border bg-card p-3.5 text-xs leading-5 text-foreground shadow-md md:flex">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-primary">Asesoría en línea</p>
            <p className="mt-0.5 text-muted-foreground">
              ¿Dudas sobre horarios, edades o pagos? Escríbenos ahora.
            </p>
          </div>
          <button
            type="button"
            onClick={dismissBubble}
            aria-label="Ocultar aviso de WhatsApp"
            className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <a
        data-testid="hero-whatsapp-floating"
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label="Contactar por WhatsApp con un asesor"
        onClick={() =>
          trackConversion("WHATSAPP_CLICK", {
            metadata: { placement: "floating_widget", path: pathname || "/" },
          })
        }
        className="flex size-12 items-center justify-center rounded-md bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:h-12 md:w-auto md:gap-2 md:rounded-full md:bg-primary md:px-4 md:text-primary-foreground md:shadow-sm md:hover:bg-primary/90"
      >
        <WhatsAppLogo className="size-12 shrink-0 md:size-6" />
        <span className="hidden text-sm font-semibold md:inline">
          Hablar con asesor
        </span>
      </a>
    </div>
  );
}
