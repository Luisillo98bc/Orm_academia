"use client";

import { useEffect, useState } from "react";
import { API_URL, fetchApi, getErrorMessage } from "@/lib/api";
import {
  Loader2,
  Award,
  ExternalLink,
  Printer,
  GraduationCap,
  Calendar,
  BookOpen,
  AlertCircle,
  Download,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface MyCertificate {
  id: string;
  code: string;
  type?: string;
  finalGrade?: number | null;
  issueDate: string;
  enrollment: {
    cohort: {
      name: string;
      startDate: string;
      endDate: string;
      course: {
        name: string;
        code: string;
        level: string;
        imageUrl?: string | null;
      };
    };
  };
}

export default function MyCertificatesPage() {
  const [loading, setLoading] = useState(true);
  const [certificates, setCertificates] = useState<MyCertificate[]>([]);
  const [error, setError] = useState("");

  const loadCertificates = async () => {
    setLoading(true);
    try {
      const res = await fetchApi("/certificates/me");
      setCertificates(res.data || []);
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al cargar certificados"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadCertificates();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const getLevelBadge = (level: string) => {
    const styles: Record<string, string> = {
      BEGINNER: "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success-foreground)]/20",
      INTERMEDIATE: "bg-[var(--info)] text-[var(--info-foreground)] border-[var(--info-foreground)]/20",
      ADVANCED: "bg-[var(--warning)] text-[var(--warning-foreground)] border-[var(--warning-foreground)]/20",
    };
    const labels: Record<string, string> = {
      BEGINNER: "Desde cero",
      INTERMEDIATE: "Intermedio",
      ADVANCED: "Avanzado",
    };
    return (
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[level] || "border-border bg-muted text-muted-foreground"}`}
      >
        {labels[level] || level}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-muted-foreground animate-pulse">
          Cargando tus certificados...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-gradient-to-r from-primary/5 via-primary/10 to-transparent border border-primary/20 rounded-2xl p-6 md:p-8">
        <h2 className="text-3xl font-bold tracking-tight text-primary flex items-center gap-3">
          <GraduationCap className="h-8 w-8" />
          Mis Certificados
        </h2>
        <p className="text-muted-foreground mt-2 max-w-xl">
          Aquí encontrarás todos los certificados que has obtenido al completar
          tus cursos. Puedes visualizar, imprimir o compartir cada diploma.
        </p>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 p-4 text-[var(--error-text)] bg-[var(--error-surface)] rounded-lg border border-[var(--error-text)]/20">
          <AlertCircle className="h-5 w-5" />
          <p>{error}</p>
        </div>
      )}

      {certificates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="p-6 rounded-full bg-muted/50 mb-6">
            <Award className="h-16 w-16 text-muted-foreground/50" />
          </div>
          <h3 className="text-xl font-semibold mb-2">
            Aún no tienes certificados
          </h3>
          <p className="text-muted-foreground max-w-md">
            Completa tus cursos para obtener certificados de finalización. Una
            vez completados, aparecerán aquí.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {certificates.map((cert) => (
            <div
              key={cert.id}
              className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-raised)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40"
            >
              {/* Obsidian & Signal Mini Header */}
              <div className="relative overflow-hidden border-b border-[var(--signal)]/35 bg-[#0C1424] px-5 py-3.5 text-[#F4F7FB]">
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FC4C00]" />
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#FF7A40]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {cert.type === "GRADES" ? "Certificado de Notas" : "Diploma Oficial"}
                  </span>
                  <span className="rounded border border-white/20 bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    {cert.code}
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-5">
                {/* Course Name */}
                <div className="mb-3.5 flex items-start gap-3">
                  <div className="shrink-0 rounded-xl border border-primary/20 bg-primary/10 p-2.5">
                    <BookOpen className="h-5 w-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-editorial text-lg font-bold leading-snug line-clamp-2 text-foreground">
                      {cert.enrollment.cohort.course.name}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {cert.enrollment.cohort.name}
                    </p>
                  </div>
                </div>

                {/* Badges */}
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {getLevelBadge(cert.enrollment.cohort.course.level)}
                  {cert.type === "GRADES" && cert.finalGrade != null && (
                    <span className="inline-flex items-center rounded-full border border-[#C9933B]/40 bg-[#FAF7F0] px-2.5 py-0.5 text-xs font-bold text-[#081F3C]">
                      Nota: {cert.finalGrade.toFixed(2)} / 20
                    </span>
                  )}
                </div>

                {/* Details */}
                <div className="mt-auto space-y-2 border-t border-border/60 pt-3.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>
                      Emitido el{" "}
                      <strong className="font-semibold text-foreground">
                        {new Date(cert.issueDate).toLocaleDateString("es-ES", {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-5 flex gap-2">
                  <Button
                    className="flex-1 gap-2"
                    onClick={() =>
                      window.open(`/verify/${encodeURIComponent(cert.code)}`, "_blank", "noopener,noreferrer")
                    }
                  >
                    <ExternalLink className="h-4 w-4" />
                    Ver Diploma
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    asChild
                    title="Descargar PDF oficial"
                  >
                    <a
                      href={`${API_URL}/certificates/verify/${encodeURIComponent(cert.code)}/pdf`}
                      download={`Certificado-${cert.code}.pdf`}
                      aria-label={`Descargar PDF del certificado ${cert.code}`}
                    >
                      <Download className="h-4 w-4" />
                    </a>
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() =>
                      window.open(`/verify/${encodeURIComponent(cert.code)}/print`, "_blank", "noopener,noreferrer")
                    }
                    title="Imprimir diploma"
                    aria-label={`Imprimir certificado ${cert.code}`}
                  >
                    <Printer className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
