"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { API_URL } from "@/lib/api";
import { usePublicBrand } from "@/components/brand-logo";
import { CertificateDiploma } from "@/components/certificate-diploma";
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

        {/* Diploma - landscape oriented sobre Claustro Zafiro, Oro y Papiro */}
        <div className="w-full max-w-[1100px] print:max-w-none">
          <CertificateDiploma
            academyName={academyName}
            brand={brand}
            type={cert.type}
            studentName={`${user.firstName} ${user.lastName}`}
            courseName={cohort.course.name}
            cohortName={cohort.name}
            durationHours={cohort.course.durationHours}
            finalGrade={cert.finalGrade}
            attendanceRate={cert.attendanceRate}
            code={cert.code}
            issueDateLabel={formatCourseDate(cert.issueDate, "long")}
            signerName={brand?.certificateTemplate?.signerName}
            signatureLabel={brand?.certificateTemplate?.signatureLabel || "Director Académico"}
            signatureImageUrl={brand?.certificateTemplate?.signatureImageUrl}
            signatureScale={brand?.certificateTemplate?.signatureScale}
            primaryColor={brand?.certificateTemplate?.primaryColor || brand?.primaryColor || "#064883"}
            qrImageUrl={`${API_URL}/certificates/verify/${encodeURIComponent(code)}/qr`}
            variant="print"
          />
        </div>
      </div>
    </>
  );
}
