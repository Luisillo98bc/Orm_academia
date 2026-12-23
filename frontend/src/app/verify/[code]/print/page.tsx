"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { BrandLogo, usePublicBrand } from "@/components/brand-logo";
import { formatCourseDate } from "@/lib/course-date";
import { useCertificateVerification } from "@/lib/use-certificate-verification";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default function PrintCertificatePage() {
  const { code } = useParams<{ code: string }>();
  const { verification, retry } = useCertificateVerification(code);
  const brand = usePublicBrand();
  const academyName = brand?.academyName || ACADEMY_NAME;
  const printedCode = useRef<string | null>(null);

  useEffect(() => {
    if (verification.status !== "verified" || printedCode.current === code) return;
    const timer = window.setTimeout(() => {
      printedCode.current = code;
      window.print();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [verification, code, academyName]);

  if (verification.status === "loading") {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" aria-label="Cargando certificado" />
      </div>
    );
  }

  if (verification.status !== "verified") {
    const unavailable = verification.status === "unavailable";
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 p-5 text-center">
        <h1 className="text-xl font-semibold">{unavailable ? "No pudimos verificar el certificado" : "Certificado no encontrado"}</h1>
        {unavailable ? <Button onClick={retry}>Reintentar</Button> : <Button asChild variant="outline"><Link href={`/verify/${encodeURIComponent(code)}`}>Volver a verificación</Link></Button>}
      </div>
    );
  }

  const cert = verification.certificate;
  const { enrollment } = cert;
  const { user, cohort } = enrollment;

  return (
    <>
      <style jsx global>{`
        @media print {
          @page {
            size: landscape;
            margin: 0;
          }
          body { margin: 0; padding: 0; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="min-h-dvh flex flex-col items-center justify-center bg-white p-4">
        {/* Print button (hidden on print) */}
        <div className="no-print mb-4 flex gap-3">
          <button
            onClick={() => window.print()}
            className="px-6 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors"
          >
            Imprimir / Guardar PDF
          </button>
          <button
            onClick={() => window.close()}
            className="px-6 py-2 bg-muted text-muted-foreground rounded-lg font-medium hover:bg-muted/80 transition-colors"
          >
            Cerrar
          </button>
        </div>

        {/* Diploma - landscape oriented */}
        <div
          className="relative w-full bg-white p-4 text-black [overflow-wrap:anywhere] sm:aspect-[1.414] sm:p-12 print:aspect-[1.414] print:p-12"
          style={{
            maxWidth: "1100px",
            border: "4px double #064883",
          }}
        >
          <div className="relative z-10 h-full flex flex-col items-center justify-center text-center">
            <BrandLogo settings={brand} compact className="mb-2 size-12 rounded-lg object-contain" />
            <h1 className="mb-1 text-balance font-serif text-2xl font-bold text-slate-800 sm:text-4xl print:text-4xl">
              CERTIFICADO DE FINALIZACIÓN
            </h1>
            <p className="mb-6 text-base font-medium text-slate-600 sm:text-lg">
              {academyName}
            </p>

            <p className="text-base text-slate-500 mb-3">Se otorga el presente certificado a:</p>
            <h2 className="mb-6 max-w-full px-2 text-2xl font-bold sm:px-8 sm:text-3xl" style={{
              borderBottom: "3px solid #064883",
              paddingBottom: "8px",
              display: "inline-block",
              color: "#064883",
            }}>
              {user.firstName} {user.lastName}
            </h2>

            <p className="text-base text-slate-500 mb-2">
              Por haber completado satisfactoriamente el curso de:
            </p>
            <h3 className="text-2xl font-bold text-slate-800 mb-1">
              {cohort.course.name}
            </h3>
            <p className="text-sm text-slate-400 mb-10">{cohort.name}</p>

            {/* Footer */}
            <div className="mt-auto grid w-full gap-4 pt-6 sm:grid-cols-3 sm:items-end print:grid-cols-3" style={{ borderTop: "1px solid #e2e8f0" }}>
              <div className="text-left">
                <p className="text-xs text-slate-400">Código de Verificación</p>
                <p className="font-mono text-sm text-slate-600 font-bold">{cert.code}</p>
              </div>
              <div className="text-center">
                <div className="w-40 border-b border-slate-300 mb-1" />
                <p className="text-xs text-slate-400">Firma Autorizada</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400">Fecha de Emisión</p>
                <p className="text-sm text-slate-600 font-bold">
                  {formatCourseDate(cert.issueDate, "long")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
