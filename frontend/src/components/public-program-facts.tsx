import { formatCourseDate } from "@/lib/course-date";
import { formatMoney, getCohortPricing } from "@/lib/money";
import type { Cohort } from "@/types/domain";

type PublicProgramFactsProps = {
  audience: string | null;
  level: string;
  cohort?: Cohort;
  project?: string;
};

export function PublicProgramFacts({ audience, level, cohort, project }: PublicProgramFactsProps) {
  const pricing = cohort ? getCohortPricing(cohort) : null;
  const installments = Math.max(1, Number(cohort?.installments ?? 1));

  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-xl bg-[var(--public-facts-surface)] px-3.5 py-3 text-sm leading-snug">
      <dt className="text-muted-foreground">{audience ? "Edad" : "Nivel"}</dt>
      <dd className="font-medium">{audience || level}</dd>
      {project && <><dt className="text-muted-foreground">Proyecto</dt><dd className="font-medium">{project}</dd></>}
      <dt className="text-muted-foreground">Inicio</dt>
      <dd className="font-medium">{cohort ? <time dateTime={cohort.startDate}>{formatCourseDate(cohort.startDate)}</time> : "Por anunciar"}</dd>
      <dt className="text-muted-foreground">Horario</dt>
      <dd className="font-medium">{cohort?.schedule || "Por confirmar"}</dd>
      <dt className="self-center text-muted-foreground">Precio total</dt>
      <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {pricing ? (
          <>
            <span className="font-bold tabular-nums">{pricing.finalPrice > 0 ? `S/ ${formatMoney(pricing.finalPrice * installments)}` : "Gratis"}</span>
            {pricing.finalPrice > 0 && installments > 1 && <span className="text-xs text-muted-foreground">{installments} cuotas de S/ {formatMoney(pricing.finalPrice)}</span>}
            {pricing.discountActive && <s className="text-xs tabular-nums text-muted-foreground">S/ {formatMoney(pricing.basePrice * installments)}</s>}
          </>
        ) : <span className="font-medium">Por confirmar</span>}
      </dd>
    </dl>
  );
}
