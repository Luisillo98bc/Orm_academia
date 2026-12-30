"use client";

import { useId } from "react";
import Image from "next/image";
import { ACADEMY_NAME } from "@/lib/brand";
import { getMediaUrl } from "@/lib/media";
import { BrandLogo } from "@/components/brand-logo";
import { AcademyEmblemIcon } from "@/components/ui/academy-icons";
import type { PublicPlatformSettings } from "@/types/domain";
import { cn } from "@/lib/utils";

export interface CertificateDiplomaProps {
  academyName?: string;
  brand?: PublicPlatformSettings | null;
  title?: string;
  type?: "COMPLETION" | "GRADES" | string;
  studentName: string;
  courseName: string;
  cohortName?: string | null;
  durationHours?: number | null;
  finalGrade?: number | null;
  attendanceRate?: number | null;
  code: string;
  issueDateLabel: string;
  signerName?: string | null;
  signatureLabel?: string;
  signatureImageUrl?: string | null;
  signatureScale?: number | null;
  primaryColor?: string;
  qrImageUrl?: string | null;
  verifyHint?: string;
  /** "verify" for public verification page, "print" for A4 landscape print sheet, "preview" for compact admin template preview */
  variant?: "verify" | "print" | "preview";
  className?: string;
}

function CornerOrnament({
  position,
  primaryColor,
}: {
  position: "tl" | "tr" | "bl" | "br";
  primaryColor: string;
}) {
  const posClass = {
    tl: "left-2.5 top-2.5 sm:left-4 sm:top-4",
    tr: "right-2.5 top-2.5 sm:right-4 sm:top-4 -scale-x-100",
    bl: "bottom-2.5 left-2.5 sm:bottom-4 sm:left-4 -scale-y-100",
    br: "bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 -scale-x-100 -scale-y-100",
  }[position];

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 44 44"
      fill="none"
      className={cn(
        "pointer-events-none absolute h-9 w-9 sm:h-11 sm:w-11 print:h-11 print:w-11",
        posClass,
      )}
    >
      <path d="M0 0H42L0 42V0Z" fill={primaryColor} fillOpacity="0.075" />
      <path
        d="M32 1.5H1.5V32"
        stroke="#081F3C"
        strokeWidth="2.5"
        strokeLinecap="square"
      />
      <path
        d="M24 7.5H7.5V24"
        stroke="#C9933B"
        strokeWidth="1.25"
        strokeLinecap="square"
      />
      <path d="M13 9.5L16.5 13L13 16.5L9.5 13L13 9.5Z" fill="#E5A243" />
    </svg>
  );
}

function OfficialGoldSealSvg({
  primaryColor,
  compact = false,
}: {
  primaryColor: string;
  compact?: boolean;
}) {
  const uid = useId();
  const outerGradId = `certGoldOuter-${uid}`;
  const innerGradId = `certGoldInner-${uid}`;
  // 24-point scalloped gold rosette path
  const points = 24;
  const cx = 56;
  const cy = 46;
  const outerR = 39;
  const innerR = 34;
  const starPoints = Array.from({ length: points * 2 }, (_, idx) => {
    const r = idx % 2 === 0 ? outerR : innerR;
    const angle = (idx * Math.PI) / points - Math.PI / 2;
    return `${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`;
  }).join(" ");

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 112 108"
      fill="none"
      className={cn(
        "mx-auto shrink-0 drop-shadow-[0_4px_10px_rgba(8,31,60,0.14)]",
        compact ? "h-20 w-20" : "h-24 w-24 sm:h-[104px] sm:w-[104px]",
      )}
    >
      <defs>
        <linearGradient id={outerGradId} x1="16" y1="8" x2="96" y2="86" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EBC069" />
          <stop offset="48%" stopColor="#C9933B" />
          <stop offset="100%" stopColor="#9A6D22" />
        </linearGradient>
        <linearGradient id={innerGradId} x1="26" y1="18" x2="86" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5D388" />
          <stop offset="100%" stopColor="#C9933B" />
        </linearGradient>
      </defs>

      {/* Twin ceremonial ribbons */}
      <path d="M51 64H32L27 104L39.5 94L50 104L51 64Z" fill="#081F3C" />
      <path d="M47 68L45.5 98" stroke="#E5A243" strokeWidth="1.2" />
      <path d="M61 64H80L85 104L72.5 94L62 104L61 64Z" fill="#081F3C" />
      <path d="M65 68L66.5 98" stroke="#E5A243" strokeWidth="1.2" />

      {/* 24-point scalloped gold rosette */}
      <polygon
        points={starPoints}
        fill={`url(#${outerGradId})`}
        stroke="#9A6D22"
        strokeWidth="1"
      />
      <circle cx={cx} cy={cy} r="30.5" fill={`url(#${innerGradId})`} stroke="#9A6D22" strokeWidth="0.7" />
      <circle cx={cx} cy={cy} r="26" fill="#081F3C" stroke="#FFFDF9" strokeWidth="1.1" />
      <circle cx={cx} cy={cy} r="21.5" stroke="#E5A243" strokeWidth="0.9" strokeDasharray="2.2 1.6" />

      {/* Center heraldic diamond */}
      <path d="M56 29.5L60.2 33.7L56 37.9L51.8 33.7L56 29.5Z" fill="#E5A243" />
      <path d="M56 31.8L57.9 33.7L56 35.6L54.1 33.7L56 31.8Z" fill={primaryColor} />

      {/* Side diamonds */}
      <path d="M40.5 44L42.5 46L40.5 48L38.5 46L40.5 44Z" fill="#E5A243" />
      <path d="M71.5 44L73.5 46L71.5 48L69.5 46L71.5 44Z" fill="#E5A243" />

      {/* Micro official lettering */}
      <text
        x={cx}
        y="48.5"
        textAnchor="middle"
        fill="#FFFDF9"
        fontSize="7"
        fontWeight="700"
        letterSpacing="1.4"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        OFICIAL
      </text>
      <text
        x={cx}
        y="57.5"
        textAnchor="middle"
        fill="#E5A243"
        fontSize="5.4"
        fontWeight="700"
        letterSpacing="0.9"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        VERIFICADO
      </text>
    </svg>
  );
}

function PreviewQrPlaceholder({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 42 42"
      fill="none"
      className={cn("h-14 w-14 shrink-0 rounded bg-white p-1", className)}
    >
      <rect x="2" y="2" width="12" height="12" rx="1.5" stroke="#081F3C" strokeWidth="2.5" />
      <rect x="6" y="6" width="4" height="4" fill="#081F3C" />
      <rect x="28" y="2" width="12" height="12" rx="1.5" stroke="#081F3C" strokeWidth="2.5" />
      <rect x="32" y="6" width="4" height="4" fill="#081F3C" />
      <rect x="2" y="28" width="12" height="12" rx="1.5" stroke="#081F3C" strokeWidth="2.5" />
      <rect x="6" y="32" width="4" height="4" fill="#081F3C" />
      <path
        d="M18 4h4v4h-4V4zm0 8h4v4h-4v-4zm4 4h4v4h-4v-4zm-8 4h4v4h-4v-4zm12 0h4v4h-4v-4zm8 0h4v4h-4v-4zm-16 8h4v4h-4v-4zm8 0h4v4h-4v-4zm4 4h4v4h-4v-4zm-12 4h4v4h-4v-4zm16-8h4v4h-4v-4zm0 8h4v4h-4v-4z"
        fill="#081F3C"
      />
    </svg>
  );
}

export function CertificateDiploma({
  academyName = ACADEMY_NAME,
  brand,
  title,
  type = "COMPLETION",
  studentName,
  courseName,
  cohortName,
  durationHours,
  finalGrade,
  attendanceRate,
  code,
  issueDateLabel,
  signerName,
  signatureLabel = "Director Académico",
  signatureImageUrl,
  signatureScale,
  primaryColor = "#064883",
  qrImageUrl,
  verifyHint,
  variant = "verify",
  className,
}: CertificateDiplomaProps) {
  const isGrades = type === "GRADES";
  const isPreview = variant === "preview";
  const isPrint = variant === "print";
  const resolvedTitle =
    title?.trim() ||
    (isGrades ? "Certificado de Notas" : "Certificado de Finalización");
  const cleanSignerName = signerName?.trim() || "";
  const cleanSignatureLabel = signatureLabel?.trim() || "Director Académico";
  const rawSig = signatureImageUrl?.trim() || "";
  const resolvedSignatureSrc = rawSig
    ? rawSig.startsWith("blob:") || rawSig.startsWith("data:")
      ? rawSig
      : getMediaUrl(rawSig)
    : null;
  const resolvedSignatureScale =
    typeof signatureScale === "number" && Number.isFinite(signatureScale)
      ? Math.min(220, Math.max(80, signatureScale)) / 100
      : 1.35;

  const metaItems: string[] = [];
  const cleanCohort = cohortName?.trim();
  if (cleanCohort && cleanCohort.toLowerCase() !== courseName.trim().toLowerCase()) {
    metaItems.push(cleanCohort);
  }
  if (durationHours && durationHours > 0) {
    metaItems.push(`${durationHours} horas lectivas`);
  }
  if (isGrades && attendanceRate !== undefined && attendanceRate !== null) {
    metaItems.push(`Asistencia: ${Math.round(attendanceRate)}%`);
  }

  const hasGradeBadge = isGrades && finalGrade !== undefined && finalGrade !== null;

  return (
    <article
      className={cn(
        "relative w-full overflow-hidden bg-[#FAF7F0] text-center text-[#081F3C] [overflow-wrap:anywhere] print:[print-color-adjust:exact] print:[-webkit-print-color-adjust:exact]",
        isPrint
          ? "rounded-none shadow-none sm:aspect-[1.414] print:aspect-[1.414]"
          : isPreview
            ? "rounded-2xl shadow-[var(--shadow-raised)]"
            : "rounded-2xl shadow-[0_22px_50px_-24px_rgba(8,31,60,0.38)]",
        className,
      )}
    >
      {/* Top & bottom sapphire + gold edge bands */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-[#081F3C]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1.5 h-[2px] bg-[#C9933B]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5 bg-[#081F3C]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-1.5 h-[2px] bg-[#C9933B]" />

      {/* Multi-layer perimeter borders */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2 border-[3px] border-[#081F3C] sm:inset-3"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[13px] border border-[#C9933B] sm:inset-[18px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[18px] border sm:inset-[23px]"
        style={{ borderColor: `${primaryColor}66` }}
      />

      {/* Stepped Art-Deco academic corner ornaments */}
      <CornerOrnament position="tl" primaryColor={primaryColor} />
      <CornerOrnament position="tr" primaryColor={primaryColor} />
      <CornerOrnament position="bl" primaryColor={primaryColor} />
      <CornerOrnament position="br" primaryColor={primaryColor} />

      {/* Subtle architectural guilloche watermark */}
      <svg
        aria-hidden="true"
        viewBox="0 0 420 420"
        fill="none"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[78%] w-auto max-w-none -translate-x-1/2 -translate-y-1/2 opacity-[0.045]"
      >
        <circle cx="210" cy="210" r="118" stroke={primaryColor} strokeWidth="1" />
        <circle cx="210" cy="210" r="144" stroke="#C9933B" strokeWidth="1.2" />
        <circle cx="210" cy="210" r="170" stroke={primaryColor} strokeWidth="1.5" />
        <circle cx="210" cy="210" r="196" stroke="#C9933B" strokeWidth="1" />
        {Array.from({ length: 16 }, (_, idx) => {
          const angle = (idx * Math.PI * 2) / 16;
          return (
            <line
              key={idx}
              x1={210 + Math.cos(angle) * 118}
              y1={210 + Math.sin(angle) * 118}
              x2={210 + Math.cos(angle) * 196}
              y2={210 + Math.sin(angle) * 196}
              stroke={primaryColor}
              strokeWidth="0.8"
            />
          );
        })}
      </svg>

      {/* Main Content */}
      <div
        className={cn(
          "relative z-10 flex h-full flex-col justify-between",
          isPreview
            ? "px-5 py-6 sm:px-8 sm:py-7"
            : isPrint
              ? "px-6 py-7 sm:px-12 sm:py-9 print:px-12 print:py-8"
              : "px-5 py-7 sm:px-10 sm:py-10 lg:px-14 lg:py-11",
        )}
      >
        {/* Top Crest + Institutional Header */}
        <header className="flex flex-col items-center">
          {/* Medallion flanked by horizontal gold hairlines */}
          <div className="mb-3 flex w-full max-w-md items-center justify-center gap-3 sm:mb-4">
            <span aria-hidden="true" className="hidden h-px flex-1 bg-gradient-to-r from-transparent via-[#C9933B] to-[#C9933B] sm:block" />
            <span aria-hidden="true" className="hidden h-1.5 w-1.5 rotate-45 bg-[#E5A243] sm:block" />
            <div
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full border-2 border-[#C9933B] bg-[#FFFDF9] p-1.5 shadow-xs",
                isPreview ? "h-12 w-12" : "h-14 w-14 sm:h-16 sm:w-16",
              )}
            >
              <div
                className="flex h-full w-full items-center justify-center rounded-full border"
                style={{ borderColor: `${primaryColor}45` }}
              >
                {brand ? (
                  <BrandLogo
                    settings={brand}
                    compact
                    surface="light"
                    className={cn("object-contain", isPreview ? "size-7" : "size-8 sm:size-9")}
                    fallback={
                      <AcademyEmblemIcon
                        className={cn(isPreview ? "h-6 w-6" : "h-7 w-7 sm:h-8 sm:w-8")}
                        style={{ color: primaryColor }}
                      />
                    }
                  />
                ) : (
                  <AcademyEmblemIcon
                    className={cn(isPreview ? "h-6 w-6" : "h-7 w-7 sm:h-8 sm:w-8")}
                    style={{ color: primaryColor }}
                  />
                )}
              </div>
            </div>
            <span aria-hidden="true" className="hidden h-1.5 w-1.5 rotate-45 bg-[#E5A243] sm:block" />
            <span aria-hidden="true" className="hidden h-px flex-1 bg-gradient-to-l from-transparent via-[#C9933B] to-[#C9933B] sm:block" />
          </div>

          <p
            className={cn(
              "font-bold uppercase text-[#9A490F]",
              isPreview
                ? "text-[9px] tracking-[0.2em]"
                : "text-[10px] tracking-[0.22em] sm:text-[11px]",
            )}
          >
            Documento Oficial · Certificación Académica
          </p>

          <p
            className={cn(
              "mt-1 font-bold uppercase",
              isPreview
                ? "text-xs tracking-[0.24em]"
                : "text-xs tracking-[0.26em] sm:text-sm",
            )}
            style={{ color: primaryColor }}
          >
            {academyName}
          </p>

          {isPreview ? (
            <p className="font-editorial mt-2 text-balance text-xl font-bold leading-tight text-[#081F3C] sm:text-2xl">
              {resolvedTitle}
            </p>
          ) : (
            <h1
              className={cn(
                "font-editorial mt-2 max-w-full text-balance font-bold leading-tight text-[#081F3C]",
                isPrint
                  ? "text-2xl sm:text-4xl print:text-[2.4rem]"
                  : "text-[1.45rem] sm:text-4xl lg:text-[2.65rem]",
              )}
            >
              {resolvedTitle}
            </h1>
          )}

          {/* Ornamental divider */}
          <div aria-hidden="true" className="mt-3 flex items-center justify-center gap-2 sm:mt-4">
            <span className="h-px w-16 bg-gradient-to-r from-transparent to-[#C9933B] sm:w-28" />
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: primaryColor }} />
            <span className="h-2 w-2 rotate-45 bg-[#E5A243]" />
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: primaryColor }} />
            <span className="h-px w-16 bg-gradient-to-l from-transparent to-[#C9933B] sm:w-28" />
          </div>
        </header>

        {/* Recipient & Program Ceremonial Panel */}
        <section
          className={cn(
            "relative mx-auto w-full rounded-xl border border-[#E3D5BC] bg-[#FFFDF9]/95",
            isPreview
              ? "my-4 px-4 py-4 sm:px-6 sm:py-5"
              : isPrint
                ? "my-5 px-5 py-5 sm:px-8 sm:py-6"
                : "my-5 px-4 py-5 sm:my-7 sm:px-8 sm:py-7",
          )}
        >
          {/* Subtle gold inner panel corner ticks */}
          <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 border-l border-t border-[#C9933B]" />
          <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 border-r border-t border-[#C9933B]" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-[#C9933B]" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b border-r border-[#C9933B]" />

          <p
            className={cn(
              "font-editorial italic text-[#4D5660]",
              isPreview ? "text-xs" : "text-sm sm:text-base",
            )}
          >
            Se otorga el presente diploma en reconocimiento a
          </p>

          {isPreview ? (
            <p className="font-editorial mt-1.5 text-balance text-2xl font-bold text-[#081F3C] sm:text-[1.75rem]">
              {studentName}
            </p>
          ) : (
            <h2
              className={cn(
                "font-editorial mt-2 text-balance font-bold text-[#081F3C]",
                isPrint
                  ? "text-2xl sm:text-4xl print:text-[2.35rem]"
                  : "text-2xl sm:text-4xl lg:text-[2.6rem]",
              )}
            >
              {studentName}
            </h2>
          )}

          {/* Double gold + sapphire recipient underline */}
          <div aria-hidden="true" className="mx-auto mt-2.5 flex flex-col items-center gap-1 sm:mt-3">
            <span className="h-[2px] w-44 max-w-[82%] bg-gradient-to-r from-transparent via-[#E5A243] to-transparent sm:w-72" />
            <span
              className="h-px w-24 max-w-[50%] opacity-60 sm:w-36"
              style={{ backgroundColor: primaryColor }}
            />
          </div>

          <p
            className={cn(
              "mt-3.5 text-[#4D5660] sm:mt-4",
              isPreview ? "text-[11px]" : "text-xs sm:text-sm",
            )}
          >
            {isGrades
              ? "Por haber alcanzado las calificaciones aprobatorias en el programa académico"
              : "Por haber completado y aprobado satisfactoriamente el programa académico"}
          </p>

          {isPreview ? (
            <p
              className="font-display mt-1.5 text-balance text-base font-bold sm:text-lg"
              style={{ color: primaryColor }}
            >
              {courseName}
            </p>
          ) : (
            <h3
              className={cn(
                "font-display mt-1.5 text-balance font-bold",
                isPrint
                  ? "text-xl sm:text-2xl print:text-[1.65rem]"
                  : "text-lg sm:text-2xl lg:text-[1.8rem]",
              )}
              style={{ color: primaryColor }}
            >
              {courseName}
            </h3>
          )}

          {(metaItems.length > 0 || hasGradeBadge) && (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 sm:mt-4">
              {metaItems.length > 0 && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border border-[#DDD1BA] bg-[#F4EFE4] font-semibold text-[#131B25]",
                    isPreview ? "px-2.5 py-0.5 text-[10px]" : "px-3.5 py-1 text-xs",
                  )}
                >
                  {metaItems.join("  ·  ")}
                </span>
              )}
              {hasGradeBadge && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border border-[#E5A243] bg-[#081F3C] font-bold tracking-wide text-white",
                    isPreview ? "px-3 py-0.5 text-[10px]" : "px-4 py-1 text-xs",
                  )}
                >
                  NOTA FINAL: {finalGrade!.toFixed(2)} / 20
                </span>
              )}
            </div>
          )}
        </section>

        {/* Ceremonial 3-Column Footer */}
        <footer className="border-t border-[#E3D5BC] pt-4 sm:pt-5">
          <div
            className={cn(
              "grid items-center gap-5",
              isPreview
                ? "grid-cols-1 sm:grid-cols-[1fr_auto_1fr] sm:gap-3"
                : "grid-cols-1 sm:grid-cols-[1fr_auto_1fr] sm:gap-5 print:grid-cols-[1fr_auto_1fr] print:gap-5",
            )}
          >
            {/* Left: Signature & Issue Date */}
            <div className="flex flex-col items-center text-center">
              <div
                className={cn(
                  "relative flex items-end justify-center overflow-visible",
                  isPreview ? "-mb-3.5 h-16 w-48" : "-mb-4 h-20 w-56 sm:h-24 sm:w-64",
                )}
              >
                {resolvedSignatureSrc ? (
                  <Image
                    unoptimized
                    src={resolvedSignatureSrc}
                    alt={`Firma de ${cleanSignerName || cleanSignatureLabel}`}
                    width={260}
                    height={96}
                    style={{
                      transform: `translateY(${isPreview ? 5 : 7}px) scale(${resolvedSignatureScale})`,
                      transformOrigin: "center bottom",
                    }}
                    className="max-h-full max-w-full object-contain object-bottom"
                  />
                ) : null}
              </div>
              <div
                className={cn("relative z-10 h-px", isPreview ? "w-36" : "w-48")}
                style={{ backgroundColor: primaryColor }}
              />
              {cleanSignerName ? (
                <>
                  <p
                    className={cn(
                      "mt-1.5 font-bold text-[#081F3C]",
                      isPreview ? "text-[11px]" : "text-xs sm:text-sm",
                    )}
                  >
                    {cleanSignerName}
                  </p>
                  <p className={cn("text-[#4D5660]", isPreview ? "text-[10px]" : "text-xs")}>
                    {cleanSignatureLabel} · {academyName}
                  </p>
                </>
              ) : (
                <>
                  <p
                    className={cn(
                      "mt-1.5 font-bold text-[#081F3C]",
                      isPreview ? "text-[11px]" : "text-xs sm:text-sm",
                    )}
                  >
                    {cleanSignatureLabel}
                  </p>
                  <p className={cn("text-[#4D5660]", isPreview ? "text-[10px]" : "text-xs")}>
                    {academyName}
                  </p>
                </>
              )}
              <p
                className={cn(
                  "mt-1 font-semibold text-[#9A490F]",
                  isPreview ? "text-[10px]" : "text-[11px] sm:text-xs",
                )}
              >
                Emitido el {issueDateLabel}
              </p>
            </div>

            {/* Center: Embossed Gold & Sapphire Official Seal */}
            <div className="flex items-center justify-center">
              <OfficialGoldSealSvg primaryColor={primaryColor} compact={isPreview} />
            </div>

            {/* Right: QR Verification Card */}
            <div className="flex justify-center sm:justify-end print:justify-end">
              <div
                className={cn(
                  "relative flex w-full max-w-[270px] items-center gap-3 overflow-hidden rounded-xl border border-[#DDD1BA] bg-white text-left shadow-2xs",
                  isPreview ? "p-2.5" : "p-3",
                )}
              >
                <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-[3px] rounded-r bg-[#C9933B]" />
                {qrImageUrl ? (
                  <Image
                    unoptimized
                    src={qrImageUrl}
                    alt="Código QR de verificación"
                    width={isPreview ? 56 : 74}
                    height={isPreview ? 56 : 74}
                    className={cn(
                      "shrink-0 rounded-md border border-[#E3D5BC] bg-white p-1",
                      isPreview ? "h-14 w-14" : "h-[72px] w-[72px]",
                    )}
                  />
                ) : (
                  <PreviewQrPlaceholder className={isPreview ? "h-12 w-12" : "h-16 w-16"} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#9A490F]">
                    Verificación Oficial
                  </p>
                  <p
                    className={cn(
                      "mt-1 truncate rounded border border-[#DDD1BA] bg-[#F4EFE4] px-2 py-0.5 font-mono font-bold text-[#081F3C]",
                      isPreview ? "text-[10px]" : "text-[11px] sm:text-xs",
                    )}
                    title={code}
                  >
                    {code}
                  </p>
                  <p className="mt-1 text-[10px] leading-tight text-[#4D5660]">
                    {verifyHint || "Escanea el QR para validar autenticidad en línea."}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Micro security footer strip */}
          <p
            className={cn(
              "mt-4 text-center font-medium tracking-[0.08em] text-[#737D89]",
              isPreview ? "text-[8px]" : "text-[9px] sm:text-[10px]",
            )}
          >
            {academyName.toUpperCase()} · REGISTRO DIGITAL VERIFICABLE · {code}
          </p>
        </footer>
      </div>
    </article>
  );
}
