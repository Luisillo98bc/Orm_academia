import { formatCourseDate } from "@/lib/course-date";
import { formatMoney, getCohortPricing } from "@/lib/money";
import type { Cohort } from "@/types/domain";

export function ProgramEditionSummary({ cohort, perInstallment }: { cohort: Cohort; perInstallment?: number }) {
  const finalPrice = perInstallment ?? getCohortPricing(cohort).finalPrice;
  const installments = Math.max(1, cohort.installments ?? 1);
  const price = formatMoney(finalPrice);
  const total = formatMoney(Number(price) * installments);

  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-xl border border-border bg-[var(--public-facts-surface,var(--card))] p-3 text-sm sm:gap-x-5 sm:p-4" aria-label="Datos de la edición">
      <div>
        <dt className="text-muted-foreground">Inicio</dt>
        <dd className="font-semibold"><time dateTime={cohort.startDate}>{formatCourseDate(cohort.startDate, "long")}</time></dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Horario</dt>
        <dd className="font-semibold">{cohort.schedule || "Por confirmar"}</dd>
      </div>
      <div className="col-span-2 border-t border-border pt-2">
        <dt className="text-muted-foreground">Precio total</dt>
        <dd className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-lg font-semibold tabular-nums text-foreground">{finalPrice > 0 ? `S/ ${total}` : "Gratis"}</span>
          {finalPrice > 0 && installments > 1 && <span className="text-muted-foreground">{installments} cuotas mensuales de S/ {price}</span>}
        </dd>
      </div>
    </dl>
  );
}
