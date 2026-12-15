"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  Loader2,
  MonitorPlay,
  Printer,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { fetchApi } from "@/lib/api";
import { trackConversion } from "@/lib/analytics";
import { getCohortPricing } from "@/lib/money";
import { formatCourseDate as formatDate } from "@/lib/course-date";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";
import type { Cohort, PlatformSettings } from "@/types/domain";

interface BrochureModalProps {
  open: boolean;
  onClose: () => void;
  cohort: Cohort | null;
  settings?: Pick<PlatformSettings, "whatsappNumber"> | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function modalityLabel(modality?: string | null) {
  return (
    ({
      ONLINE: "Clases en línea en vivo",
      PRESENCIAL: "Presencial",
      HIBRIDA: "Modalidad híbrida",
    } as Record<string, string>)[modality || ""] || "Clases en línea"
  );
}

export function BrochureModal({ open, onClose, cohort, settings }: BrochureModalProps) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 50);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open || !cohort) return null;

  const courseName = cohort.course?.name || cohort.courseName || cohort.name;
  const { finalPrice, basePrice, discountActive } = getCohortPricing(cohort);
  const objectives = cohort.course?.whatYouWillLearn
    ? cohort.course.whatYouWillLearn
        .split("\n")
        .map((line) => line.replace(/^- /, "").trim())
        .filter(Boolean)
    : [
        "Clases guiadas en vivo con acompañamiento docente permanente",
        "Proyectos prácticos evaluados paso a paso en el campus virtual",
        "Materiales descargables, ejercicios y seguimiento de avance",
        "Certificado digital con código único de verificación QR",
      ];

  const whatsappNumber = admissionsWhatsAppNumber(settings?.whatsappNumber);
  const whatsappBrochureHref = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    `Hola, acabo de solicitar el temario del programa "${courseName}" (${cohort.name}) y me gustaría recibir el brochure detallado.`,
  )}` : null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      const isEmail = contact.includes("@");
      const validUuid = UUID_REGEX.test(cohort.id) ? cohort.id : undefined;
      await fetchApi("/prospects", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: isEmail ? contact.trim() : undefined,
          phone: isEmail ? undefined : contact.trim(),
          cohortId: validUuid,
          message: `Solicitud de descarga de Temario / Brochure para: ${courseName} (${cohort.name})`,
          privacyConsent,
          source: "BROCHURE_MODAL",
        }),
      });
      trackConversion("PROGRAM_VIEW", {
        cohortId: cohort.id,
        metadata: { action: "brochure_requested", courseName },
      });
      setUnlocked(true);
    } catch {
      setError("No pudimos procesar la solicitud. Verifica tus datos e inténtalo de nuevo.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="brochure-modal-title"
      ref={dialogRef}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-2xl dark:border-slate-800 dark:bg-brand-ink dark:text-slate-50 sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana de temario"
          className="cursor-pointer absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X className="h-4 w-4" />
        </button>

        {!unlocked ? (
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-info px-3 py-1 text-xs font-bold uppercase tracking-wider text-info-foreground">
              <FileText className="h-3.5 w-3.5" />
              Brochure y Plan de Estudios
            </div>

            <h2 id="brochure-modal-title" className="mt-3 text-2xl font-bold tracking-tight text-foreground">
              Descargar temario: {courseName}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Ingresa tus datos para ver y descargar la ficha académica completa con fechas, inversión, requisitos y módulos del programa.
            </p>

            <div className="mt-4 flex flex-wrap gap-3 rounded-xl border border-border bg-muted/60 p-3.5 text-xs text-foreground/85">
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <CalendarDays className="h-4 w-4 text-primary" /> Inicio: {formatDate(cohort.startDate)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <Clock3 className="h-4 w-4 text-primary" /> {cohort.course?.durationHours ? `${cohort.course.durationHours} horas` : "Programa intensivo"}
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <MonitorPlay className="h-4 w-4 text-primary" /> {modalityLabel(cohort.modality)}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="brochure-name" className="block text-sm font-semibold text-foreground">
                  Nombre completo
                </label>
                <Input
                  id="brochure-name"
                  ref={nameInputRef}
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. María Fernández"
                  className="mt-1.5"
                />
              </div>

              <div>
                <label htmlFor="brochure-contact" className="block text-sm font-semibold text-foreground">
                  WhatsApp o Correo electrónico
                </label>
                <Input
                  id="brochure-contact"
                  required
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Ej. 999 888 777 o correo@ejemplo.com"
                  className="mt-1.5"
                />
              </div>

              <label className="cursor-pointer flex items-start gap-2.5 text-xs leading-5 text-muted-foreground">
                <input
                  required
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  className="cursor-pointer mt-0.5 h-4 w-4 rounded border-input accent-primary"
                />
                <span>
                  Acepto recibir la información del programa conforme a la{" "}
                  <Link href="/privacy" className="font-semibold text-primary underline">
                    política de privacidad
                  </Link>
                  .
                </span>
              </label>

              {error && (
                <p role="alert" className="rounded-lg border border-[var(--error-text)]/20 bg-[var(--error-surface)] px-3 py-2 text-xs font-medium text-[var(--error-text)]">
                  {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={sending}
                className="cursor-pointer h-12 w-full rounded-xl font-semibold"
              >
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Ver y descargar ficha del programa
              </Button>
            </form>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-success-foreground">
                  Ficha desbloqueada
                </p>
                <h2 id="brochure-modal-title" className="text-xl font-bold text-foreground">
                  {courseName}
                </h2>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/60 p-4">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-muted-foreground">Edición</span>
                  <strong className="mt-0.5 block text-foreground">{cohort.name}</strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Inicio</span>
                  <strong className="mt-0.5 block tabular-nums text-foreground">{formatDate(cohort.startDate)}</strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Modalidad</span>
                  <strong className="mt-0.5 block text-foreground">{modalityLabel(cohort.modality)}</strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Inversión</span>
                  <strong className="mt-0.5 block tabular-nums text-primary">
                    S/ {finalPrice.toFixed(2)}{" "}
                    {discountActive && <span className="text-[11px] text-muted-foreground line-through">S/ {basePrice.toFixed(2)}</span>}
                  </strong>
                </div>
              </div>

              {cohort.schedule && (
                <p className="mt-3 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
                  <strong className="text-foreground">Horario referencial:</strong> {cohort.schedule}
                </p>
              )}
            </div>

            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <BookOpen className="h-4 w-4 text-primary" />
                Lo que lograrás en este programa
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs leading-5 text-foreground/85">
                {objectives.slice(0, 6).map((item, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-info-foreground/20 bg-info px-3.5 py-2.5 text-xs text-info-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Incluye acceso al campus virtual, grabaciones de soporte y certificado digital verificable con código QR.
            </div>

            <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => window.print()}
                className="cursor-pointer h-11 flex-1 gap-2 rounded-xl"
              >
                <Printer className="h-4 w-4" /> Imprimir / Guardar PDF
              </Button>
              {whatsappBrochureHref && <Button
                asChild
                className="cursor-pointer h-11 flex-1 gap-2 rounded-xl"
              >
                <a href={whatsappBrochureHref} target="_blank" rel="noreferrer">
                  <WhatsAppLogo className="h-4 w-4" /> Recibir en mi WhatsApp
                </a>
              </Button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
