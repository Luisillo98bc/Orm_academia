"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { API_URL } from "@/lib/api";
import { usePublicBrand } from "@/components/brand-logo";
import { useCertificateVerification } from "@/lib/use-certificate-verification";
import { formatCourseDate } from "@/lib/course-date";
import { Loader2, CheckCircle, Award, Download, Printer, Copy, Check, Share2, ShieldAlert, Search, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function VerifyCertificatePage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { verification, retry } = useCertificateVerification(code);
  const academyName = usePublicBrand()?.academyName || ACADEMY_NAME;
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleDownloadOfficialPdf = async () => {
    setDownloadingPdf(true);
    try {
      const response = await fetch(`${API_URL}/certificates/verify/${encodeURIComponent(code)}/pdf`);
      if (!response.ok) throw new Error("PDF no disponible");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Certificado-${code}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      window.open(`/verify/${encodeURIComponent(code)}/print`, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Enlace de verificación copiado al portapapeles");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar el enlace");
    }
  };

  if (verification.status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (verification.status !== "verified") {
    const unavailable = verification.status === "unavailable";
    return (
      <div className="min-h-[calc(100dvh-4rem)] flex items-center justify-center bg-background py-12">
        <div className="public-content max-w-lg rounded-3xl border border-border bg-card p-7 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--warning)] text-[var(--warning-foreground)]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
            Verificación Oficial de Certificado
          </p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            {unavailable ? "No pudimos verificar el certificado" : "No encontramos un certificado con ese código"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {unavailable ? "El servicio de verificación no está disponible en este momento. Intenta de nuevo." : <>Revisa el código <span className="font-mono font-semibold text-foreground [overflow-wrap:anywhere]">{code}</span> y vuelve a consultarlo.</>}
          </p>

          {unavailable ? <Button type="button" onClick={retry} className="mt-6">Reintentar</Button> : <form
            onSubmit={(e) => {
              e.preventDefault();
              const next = String(new FormData(e.currentTarget).get("code") || "").trim();
              if (next === code) retry();
              else if (next) router.push(`/verify/${encodeURIComponent(next)}`);
            }}
            className="mt-6 flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                key={code}
                name="code"
                defaultValue={code}
                autoCapitalize="characters"
                enterKeyHint="search"
                placeholder="Ingresa otro código (ej. CERT-2026-...)"
                aria-label="Código de certificado a verificar"
                className="h-11 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-base sm:text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/25"
              />
            </div>
            <Button type="submit" className="h-11 shrink-0 rounded-xl px-5 font-semibold">
              Verificar código
            </Button>
          </form>}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 border-t border-border pt-6 text-sm">
            <Button asChild variant="outline" className="rounded-xl">
              <Link href="/">
                <ArrowLeft className="mr-2 h-4 w-4" /> Volver al inicio
              </Link>
            </Button>
            <Button asChild variant="ghost" className="rounded-xl">
              <Link href="/cursos">Ver catálogo de programas</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const cert = verification.certificate;
  const { enrollment } = cert;
  const { user, cohort } = enrollment;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background py-4 sm:py-8">
      {/* Visualización del Certificado / Diploma */}
      <div className="public-content relative max-w-4xl overflow-hidden rounded-lg border-4 border-primary/90 bg-white p-4 text-center text-black shadow-lg [overflow-wrap:anywhere] sm:border-8 sm:p-10 lg:p-16">
        {/* Decoraciones bg */}
        <div className="absolute top-0 left-0 w-32 h-32 bg-primary/10 rounded-br-full"></div>
        <div className="absolute bottom-0 right-0 w-32 h-32 bg-primary/10 rounded-tl-full"></div>

        <Award className="mx-auto mb-4 size-12 text-yellow-600 sm:size-20" aria-hidden="true" />
        
        <h1 className="mb-2 text-balance font-serif text-2xl font-bold leading-tight text-slate-800 sm:text-4xl lg:text-5xl">
          Certificado de Finalización
        </h1>
        <p className="mb-6 text-base font-semibold text-slate-600 sm:mb-10 sm:text-xl">
          {academyName}
        </p>

        <p className="text-lg text-slate-600 mb-4">Se otorga el presente a:</p>
        <h2 className="mb-6 inline-block max-w-full border-b-2 border-slate-300 px-2 pb-3 text-2xl font-bold text-slate-800 sm:px-8 sm:text-4xl">
          {user.firstName} {user.lastName}
        </h2>

        <p className="text-lg text-slate-600 mb-4">Por haber completado exitosamente el curso de:</p>
        <h3 className="mb-2 text-lg font-bold text-slate-800 sm:text-3xl">
          {cohort.course.name}
        </h3>
        <p className="text-slate-500 mb-12">{cohort.name}</p>

        <div className="mt-6 grid gap-3 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2 sm:gap-6 sm:pt-6">
          <div className="min-w-0 sm:text-left">
            <p className="font-bold text-slate-700">Código de Verificación:</p>
            <p className="font-mono text-slate-500">{cert.code}</p>
          </div>
          
          <div className="sm:text-right">
            <p className="font-bold text-slate-700">Fecha de Emisión:</p>
            <p className="text-slate-500">{formatCourseDate(cert.issueDate, "long")}</p>
          </div>
        </div>
        <div className="mt-8 flex flex-col items-center gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:justify-center">
          <Image unoptimized src={`${API_URL}/certificates/verify/${encodeURIComponent(code)}/qr`} alt="Código QR de verificación" width={112} height={112} className="rounded-lg border border-slate-200 p-2" />
          <p className="max-w-xs text-left text-xs leading-5 text-slate-500">Escanea este código para comprobar la autenticidad directamente desde el portal académico.</p>
        </div>
      </div>

      {/* Botones de acción fuera del diploma */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button
          onClick={() => void handleDownloadOfficialPdf()}
          disabled={downloadingPdf}
          className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 gap-2"
        >
          {downloadingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Descargar PDF Oficial
        </Button>
        <Button
          variant="outline"
          onClick={() => window.open(`/verify/${encodeURIComponent(code)}/print`, "_blank", "noopener,noreferrer")}
          className="gap-2"
        >
          <Printer className="h-4 w-4" />
          Vista de impresión
        </Button>
        <Button
          variant="outline"
          onClick={() => void handleCopyLink()}
          className="gap-2 cursor-pointer"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          {copied ? "Enlace copiado" : "Copiar enlace"}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const issueDate = new Date(cert.issueDate);
            const linkedInUrl = new URL("https://www.linkedin.com/profile/add");
            linkedInUrl.searchParams.set("startTask", "CERTIFICATION_NAME");
            linkedInUrl.searchParams.set("name", cohort.course.name);
            linkedInUrl.searchParams.set("organizationName", academyName);
            linkedInUrl.searchParams.set("issueYear", String(issueDate.getFullYear()));
            linkedInUrl.searchParams.set("issueMonth", String(issueDate.getMonth() + 1));
            linkedInUrl.searchParams.set("certId", cert.code);
            linkedInUrl.searchParams.set("certUrl", window.location.href);
            window.open(linkedInUrl.toString(), "_blank", "noopener,noreferrer");
          }}
          className="gap-2 cursor-pointer border-primary/30 text-primary hover:bg-primary/10"
        >
          <Share2 className="h-4 w-4" />
          Añadir a LinkedIn
        </Button>
        <div className="bg-green-500/10 text-green-700 dark:text-green-300 px-4 py-2 rounded-md flex items-center gap-2 border border-green-500/20">
          <CheckCircle className="h-5 w-5 text-green-500" />
          <span className="font-semibold">Certificado Auténtico</span>
        </div>
      </div>
    </div>
  );
}
