import type { ReactNode } from "react";
import { academicColors, getAcademicArea, type AcademicTone } from "@/lib/academic-colors";
import { cn } from "@/lib/utils";

export function AcademicAccent({ tone, children, className, decorative = false }: {
  tone: AcademicTone;
  children: ReactNode;
  className?: string;
  decorative?: boolean;
}) {
  return (
    <span aria-hidden={decorative || undefined} className={cn("inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold", academicColors[tone].badge, className)}>
      {children}
    </span>
  );
}

export function AcademicAreaBadge({ courseName, className }: { courseName?: string | null; className?: string }) {
  const area = getAcademicArea(courseName);
  if (!area) return null;
  return <AcademicAccent tone={area.tone} className={className}>{area.label}</AcademicAccent>;
}
