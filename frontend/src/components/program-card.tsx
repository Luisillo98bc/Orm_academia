"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatCourseDate } from "@/lib/course-date";
import { formatMoney, getCohortPricing, moneyToNumber } from "@/lib/money";
import { BRAND_ASSETS } from "@/lib/brand";
import type { Cohort, Course } from "@/types/domain";

export interface ProgramCardSpecRow {
  label: string;
  value: ReactNode;
  valueClassName?: string;
}

export interface ProgramCardProps {
  course?: Partial<Course> | null;
  cohort?: Cohort | null;
  title: string;
  description?: string | null;
  /** Real course / cohort cover image displayed inside the Obsidian header */
  imageUrl?: string | null;
  /** Load image eagerly (e.g. first card above the fold) */
  imagePriority?: boolean;
  /** Monospace tech / module / syllabus summary shown at the bottom of the Obsidian plate */
  stackLine?: string | null;
  /** Optional override for top-left monospace pill (defaults to CODE · HOURS) */
  codeBadge?: string | null;
  /** Optional override for top-right pill */
  statusBadge?: string | null;
  /** Highlights card with Signal Orange border, orange top-right badge & orange CTA */
  highlighted?: boolean;
  /** Semantic heading level */
  headingAs?: "h2" | "h3";
  /** Optional class override for the root article (defaults to "public-program-card") */
  cardClassName?: string;
  /** Optional audience / level fallback when cohort has no seats info */
  audienceLabel?: string | null;
  levelLabel?: string | null;
  /** Extra or custom spec rows (defaults to Inicio / Horario en vivo / Vacantes) */
  extraRows?: ProgramCardSpecRow[];
  /** Primary CTA as Link */
  href?: string;
  ctaLabel?: string;
  ctaAriaLabel?: string;
  ctaShowArrow?: boolean;
  onCtaClick?: () => void;
  /** Custom primary action node (e.g. enroll button in dashboard catalog) */
  actionNode?: ReactNode;
  /** Optional subtle utility strip rendered cleanly beneath the price/CTA row (e.g. Compare checkbox or Ver temario) */
  utilityRow?: ReactNode;
}

export function formatCompactPrice(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  if (Math.abs(amount - Math.round(amount)) < 0.005) {
    return String(Math.round(amount));
  }
  return amount.toFixed(2);
}

export function computeWeeksBadge(cohort?: Cohort | null, fallback?: string | null): string {
  if (cohort?.startDate && cohort?.endDate) {
    const start = new Date(cohort.startDate).getTime();
    const end = new Date(cohort.endDate).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const weeks = Math.max(1, Math.round((end - start) / (7 * 24 * 60 * 60 * 1000)));
      if (weeks <= 52) {
        return weeks === 1 ? "1 semana" : `${weeks} semanas`;
      }
    }
  }
  if (cohort?.modality) {
    const mod = cohort.modality.toUpperCase();
    if (mod === "ONLINE") return "En vivo";
    if (mod === "PRESENCIAL") return "Presencial";
    if (mod === "HIBRIDA" || mod === "HYBRID") return "Híbrida";
  }
  return fallback || "En vivo";
}

export function extractStackLine(
  course?: Partial<Course> | null,
  fallbackParts?: Array<string | null | undefined>,
): string {
  const raw = course?.whatYouWillLearn?.trim();
  if (raw) {
    const items = raw
      .split(/[\n•·;|]+/)
      .map((item) => item.replace(/^[-*\d.)\s]+/, "").trim())
      .filter((item) => item.length >= 2 && item.length <= 36)
      .slice(0, 3);
    if (items.length >= 2) {
      return items.join(" · ");
    }
  }
  const cleanFallbacks = (fallbackParts ?? []).filter((part): part is string => Boolean(part && part.trim()));
  if (cleanFallbacks.length > 0) {
    return cleanFallbacks.join(" · ");
  }
  return "Clases en vivo · Proyecto práctico · Certificado QR";
}

export function isCohortStartingSoon(cohort?: Cohort | null, daysWindow = 21): boolean {
  if (!cohort?.startDate) return false;
  const start = new Date(cohort.startDate).getTime();
  if (!Number.isFinite(start)) return false;
  const diffDays = (start - Date.now()) / (24 * 60 * 60 * 1000);
  return diffDays >= -2 && diffDays <= daysWindow;
}

export function getCohortSeats(cohort?: Cohort | null): number | null {
  if (!cohort) return null;
  const capacity = cohort.maxCapacity || cohort.maxStudents;
  if (!capacity) return null;
  const enrolled = cohort.enrolledCount ?? cohort.enrollmentCount ?? cohort._count?.enrollments ?? 0;
  return Math.max(capacity - enrolled, 0);
}

export function ProgramCard({
  course,
  cohort,
  title,
  description,
  imageUrl,
  imagePriority = false,
  stackLine,
  codeBadge,
  statusBadge,
  highlighted,
  headingAs = "h3",
  cardClassName = "public-program-card",
  audienceLabel,
  levelLabel,
  extraRows,
  href,
  ctaLabel,
  ctaAriaLabel,
  ctaShowArrow,
  onCtaClick,
  actionNode,
  utilityRow,
}: ProgramCardProps) {
  const pricing = cohort ? getCohortPricing(cohort) : null;
  const installments = Math.max(1, Number(cohort?.installments ?? 1));
  const seats = getCohortSeats(cohort);
  const isFull = seats === 0;
  const isLowSeats = seats !== null && seats > 0 && seats <= 5;
  const startsSoon = isCohortStartingSoon(cohort);

  const isHighlighted =
    highlighted ?? Boolean(pricing?.discountActive || isLowSeats || startsSoon);

  const resolvedCodeBadge = (() => {
    if (codeBadge) return codeBadge;
    const parts: string[] = [];
    if (course?.code) parts.push(course.code.trim().toUpperCase());
    if (course?.durationHours && Number(course.durationHours) > 0) {
      parts.push(`${course.durationHours} HORAS`);
    }
    if (parts.length > 0) return parts.join(" · ");
    return (levelLabel || "PROGRAMA OFICIAL").toUpperCase();
  })();

  const resolvedStatusBadge = (() => {
    if (statusBadge) return statusBadge;
    if (pricing?.discountActive) return `-${pricing.discountPercentage}%`;
    if (isLowSeats) return "Últimas plazas";
    if (isHighlighted && startsSoon) return "Inicio próximo";
    return computeWeeksBadge(cohort, levelLabel);
  })();

  const resolvedStackLine =
    stackLine ||
    extractStackLine(course, [levelLabel, audienceLabel, cohort?.modality === "ONLINE" ? "En vivo" : cohort?.modality]);

  const totalFinalPrice = pricing ? pricing.finalPrice * installments : null;
  const totalBasePrice = pricing ? pricing.basePrice * installments : null;
  const installmentPrice = pricing ? pricing.finalPrice : null;
  const isFree = pricing !== null && moneyToNumber(cohort?.price) === 0;

  const scheduleLabel =
    cohort?.modality && cohort.modality.toUpperCase() !== "ONLINE"
      ? "Horario"
      : "Horario en vivo";

  const HeadingTag = headingAs;

  const resolvedCtaLabel = ctaLabel || (isHighlighted ? "Inscribirme" : "Ver programa");
  const showArrow = ctaShowArrow ?? isHighlighted;

  const seatsNode = (() => {
    if (seats === null) {
      return {
        text: audienceLabel || levelLabel || "Cupos limitados",
        className: "font-semibold text-foreground",
      };
    }
    if (isFull) {
      return {
        text: "Cupos agotados",
        className: "font-bold text-destructive",
      };
    }
    if (isLowSeats) {
      return {
        text: seats === 1 ? "Última 1 plaza" : `Últimas ${seats} plazas`,
        className: "font-bold text-[var(--signal-text)]",
      };
    }
    return {
      text: `${seats} disponibles`,
      className: "font-semibold text-[var(--success-foreground)]",
    };
  })();

  return (
    <article
      className={`${cardClassName} group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-[transform,border-color,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 ${
        isHighlighted
          ? "border-[var(--signal)]/65 shadow-[0_12px_28px_-16px_rgba(252,76,0,0.28)] hover:border-[var(--signal)]"
          : "border-border/90 shadow-xs hover:border-[var(--signal)]/45 hover:shadow-[0_14px_30px_-18px_rgba(12,20,36,0.22)]"
      }`}
    >
      {/* Obsidian Tech Header Plate with Course Cover Image */}
      <div className="relative flex aspect-[16/9] min-h-[176px] flex-col justify-between overflow-hidden bg-[#0C1424] px-4 py-3.5 text-white sm:px-5 sm:py-4">
        {imageUrl ? (
          <>
            <Image
              unoptimized={!imageUrl.startsWith("/course-images/")}
              fill
              loading={imagePriority ? "eager" : "lazy"}
              sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
              src={imageUrl}
              alt={title}
              className="object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.03]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0C1424]/70 via-[#0C1424]/15 to-[#0C1424]/90"
            />
          </>
        ) : (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_90%_15%,rgba(252,76,0,0.14),transparent_55%)]"
            />
            {/* Subtle bottom-right hexagonal Valtekia monogram watermark when no cover image */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={BRAND_ASSETS.iconDark192}
              alt=""
              aria-hidden="true"
              width={144}
              height={144}
              loading="lazy"
              className="pointer-events-none absolute -bottom-7 -right-4 h-36 w-36 select-none object-contain opacity-[0.17] transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-105"
            />
          </>
        )}

        {/* Top badges */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center rounded-md border border-white/15 bg-[#0C1424]/75 px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-white/95 backdrop-blur-md">
            {resolvedCodeBadge}
          </span>
          <span
            className={`inline-flex shrink-0 items-center rounded-md px-2.5 py-1 text-[11px] font-semibold tracking-tight ${
              isHighlighted
                ? "bg-[var(--enrollment)] font-bold text-white shadow-xs"
                : "border border-white/15 bg-[#0C1424]/75 text-white/95 backdrop-blur-md"
            }`}
          >
            {resolvedStatusBadge}
          </span>
        </div>

        {/* Bottom monospace stack / syllabus summary */}
        <p
          title={resolvedStackLine}
          className="relative z-10 mt-auto line-clamp-2 pt-5 font-mono text-xs font-medium leading-snug tracking-tight text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]"
        >
          {resolvedStackLine}
        </p>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <HeadingTag className="font-display text-lg font-bold leading-snug tracking-tight text-foreground">
          {title}
        </HeadingTag>

        {description && (
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}

        <div className="my-4 border-t border-border/75" />

        {/* Structured Key-Value Spec Rows */}
        <dl className="space-y-2.5 text-[13px] leading-snug">
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Inicio</dt>
            <dd className="min-w-0 text-right font-mono font-semibold tabular-nums text-foreground">
              {cohort?.startDate ? (
                <time dateTime={cohort.startDate}>{formatCourseDate(cohort.startDate)}</time>
              ) : (
                "Por anunciar"
              )}
            </dd>
          </div>

          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">{scheduleLabel}</dt>
            <dd
              title={cohort?.schedule || "Por confirmar"}
              className="min-w-0 text-right font-semibold leading-snug text-foreground [overflow-wrap:anywhere]"
            >
              {cohort?.schedule || "Por confirmar"}
            </dd>
          </div>

          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Vacantes</dt>
            <dd className={`min-w-0 text-right tabular-nums ${seatsNode.className}`}>
              {seatsNode.text}
            </dd>
          </div>

          {extraRows?.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
              <dd className={`min-w-0 text-right leading-snug [overflow-wrap:anywhere] ${row.valueClassName || "font-semibold text-foreground"}`}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        {/* Price & Primary CTA Footer */}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-3 pt-5">
          <div className="min-w-0 flex-1">
            {pricing ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-display text-[1.55rem] font-bold leading-none tracking-tight tabular-nums text-foreground">
                    {isFree ? "Gratis" : `S/ ${formatMoney(totalFinalPrice ?? 0)}`}
                  </span>
                  {pricing.discountActive && totalBasePrice !== null && (
                    <s className="text-xs font-medium tabular-nums text-muted-foreground">
                      S/ {formatMoney(totalBasePrice)}
                    </s>
                  )}
                </div>
                <p className="mt-1 text-xs leading-snug tabular-nums text-muted-foreground">
                  {isFree
                    ? "Acceso libre · Certificado QR"
                    : installments > 1 && installmentPrice !== null
                      ? `o ${installments} cuotas de S/ ${formatMoney(installmentPrice)}`
                      : "Pago único · Certificado QR"}
                </p>
              </>
            ) : (
              <>
                <span className="font-display text-lg font-bold leading-none text-foreground">
                  Por confirmar
                </span>
                <p className="mt-1 text-xs leading-snug text-muted-foreground">Próxima edición</p>
              </>
            )}
          </div>

          {actionNode ? (
            <div className="shrink-0">{actionNode}</div>
          ) : href ? (
            <Link
              href={href}
              aria-label={ctaAriaLabel}
              onClick={onCtaClick}
              className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                isHighlighted
                  ? "bg-[var(--enrollment)] text-white shadow-xs hover:bg-[var(--enrollment-hover)]"
                  : "bg-[#0C1424] text-white hover:bg-[#17233B] dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90"
              }`}
            >
              <span>{resolvedCtaLabel}</span>
              {showArrow && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </Link>
          ) : null}
        </div>

        {/* Optional subtle utility bar (e.g. Compare checkbox or Ver temario) */}
        {utilityRow && (
          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
            {utilityRow}
          </div>
        )}
      </div>
    </article>
  );
}
