"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchApi } from "@/lib/api";
import { courseInquiryAnchor, getSocialSourceLabel } from "@/lib/course-campaign";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { trackConversion } from "@/lib/analytics";
import { formatMoney } from "@/lib/money";

interface CourseInquiryFormProps {
  cohortId: string;
  courseName: string;
  cohortName: string;
  price: number;
  installments: number;
  schedule?: string | null;
  whatsappHref?: string;
}

export function CourseInquiryForm({ cohortId, courseName, cohortName, price, installments, schedule, whatsappHref }: CourseInquiryFormProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const isFacebookInquiry = /\/facebook\/?$/.test(pathname);
  const isFacebookCampaign = isFacebookInquiry || /\/facebook\/detalle\/?$/.test(pathname);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (isFacebookInquiry || window.location.hash === `#${courseInquiryAnchor}`) {
      sectionRef.current?.scrollIntoView({ block: "start" });
    }
  }, [isFacebookInquiry]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "idle") return;

    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const phone = String(data.get("phone") ?? "").trim();
    if (name.length < 2 || phone.replace(/\D/g, "").length < 8 || /[^\d+().\s-]/.test(phone)) {
      setError("Ingresa tu nombre y un número de celular válido.");
      return;
    }

    const socialSource = isFacebookCampaign
      ? "Facebook"
      : getSocialSourceLabel(new URLSearchParams(window.location.search).get("utm_source"));
    setError("");
    setState("sending");
    try {
      await fetchApi("/prospects", {
        method: "POST",
        body: JSON.stringify({
          name,
          phone,
          cohortId,
          source: socialSource?.toUpperCase() ?? "COHORT_INQUIRY",
          message: "Solicitó una llamada para recibir información sobre esta edición.",
          privacyConsent: data.has("privacyConsent"),
        }),
      });
      setState("sent");
    } catch {
      setError("No pudimos enviar tu solicitud. Inténtalo de nuevo en unos momentos.");
      setState("idle");
    }
  }

  const installmentAmount = formatMoney(price);
  const total = formatMoney(Number(installmentAmount) * installments);

  return (
    <section
      ref={sectionRef}
      id={courseInquiryAnchor}
      tabIndex={-1}
      aria-labelledby="course-inquiry-title"
      className="public-content mt-8 grid scroll-mt-24 gap-6 rounded-2xl border border-border bg-card p-5 sm:p-8 md:grid-cols-2 md:gap-10"
    >
      <div className="space-y-3">
        <h2 id="course-inquiry-title" className="text-2xl font-bold">Solicita información</h2>
        <p className="font-semibold">{courseName}</p>
        {cohortName !== courseName && <p className="text-sm text-muted-foreground">{cohortName}</p>}
        {schedule && <p className="text-sm text-muted-foreground">{schedule}</p>}
        <p className="text-2xl font-bold text-primary">{price > 0 ? `S/ ${total}` : "Gratis"}</p>
        {price > 0 && installments > 1 && (
          <p className="text-sm text-muted-foreground">{installments} cuotas mensuales de S/ {installmentAmount}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/">Visitar la web de la academia</Link>
          </Button>
          {whatsappHref && (
            <Button asChild variant="outline" className="hidden lg:inline-flex">
              <a href={whatsappHref} target="_blank" rel="noreferrer" onClick={() => trackConversion("WHATSAPP_CLICK", { cohortId, metadata: { placement: "cohort_inquiry" } })}>
                <WhatsAppLogo className="size-5" /> Hablar con asesor
              </a>
            </Button>
          )}
        </div>
      </div>
      {state === "sent" ? (
        <p role="status" className="self-center rounded-xl border border-primary/20 bg-primary/10 p-4 font-medium">
          Recibimos tu solicitud. Un asesor te llamará para darte más información.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" aria-busy={state === "sending"}>
          <div>
            <label htmlFor="course-inquiry-name" className="mb-1.5 block text-sm font-semibold">Nombre completo</label>
            <Input id="course-inquiry-name" name="name" autoComplete="name" required minLength={2} maxLength={200} />
          </div>
          <div>
            <label htmlFor="course-inquiry-phone" className="mb-1.5 block text-sm font-semibold">Celular</label>
            <Input id="course-inquiry-phone" name="phone" type="tel" autoComplete="tel" required maxLength={30} />
          </div>
          <div className="flex items-start gap-2 text-sm text-muted-foreground">
            <input id="course-inquiry-consent" name="privacyConsent" type="checkbox" required className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
            <div>
              <label htmlFor="course-inquiry-consent">Acepto la política de privacidad y que la academia me llame para informarme sobre esta edición.</label>{" "}
              <Link href="/privacy" target="_blank" rel="noopener" className="font-medium text-primary underline">Política de privacidad</Link>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-[var(--error-text)]">{error}</p>}
          <Button type="submit" size="lg" disabled={state === "sending"} className="w-full">
            {state === "sending" ? "Enviando…" : "Quiero que me llamen"}
          </Button>
        </form>
      )}
    </section>
  );
}
