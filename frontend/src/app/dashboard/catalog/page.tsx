"use client";

import type { Cohort, User } from "@/types/domain";
import type { Money } from "@/lib/money";

import { useState, useEffect, useMemo } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { Loader2, BookOpen, CheckCircle2, Search, SlidersHorizontal, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProgramCard, getCohortSeats, isCohortStartingSoon } from "@/components/program-card";
import { useRouter } from "next/navigation";
import { getCohortPricing, moneyToNumber } from "@/lib/money";
import { getAnalyticsSessionId, trackConversion } from "@/lib/analytics";
import { getCohortImageUrl } from "@/lib/media";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/dashboard/empty-state";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "Desde cero",
  INTERMEDIATE: "Nivel Intermedio",
  ADVANCED: "Nivel Avanzado",
};

function parseCohortMeta(cohortName?: string, courseName?: string) {
  if (!cohortName) return { code: null, group: "Edición activa" };
  const parts = cohortName.split("|").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const code = parts[0];
    const rest = parts.slice(1).filter((p) => !courseName || p.toLowerCase() !== courseName.toLowerCase());
    const group = rest.join(" · ") || parts[parts.length - 1];
    return { code, group };
  }
  return { code: null, group: cohortName };
}

export default function CatalogPage() {
  const router = useRouter();
  
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState<string | null>(null);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("ALL");
  const [price, setPrice] = useState("ALL");

  const loadCatalog = async () => {
    try {
      // Obtenemos todas las cohortes disponibles
      const [allCohorts, myEnrollments] = await Promise.all([
        fetchApi("/academic/public/cohorts"),
        fetchApi("/academic/enrollments/me").catch(() => ({ data: [] })),
      ]);
      const enrollmentItems = myEnrollments?.data || myEnrollments || [];
      setEnrolledIds(
        new Set(enrollmentItems.map((enrollment: { cohortId: string }) => enrollment.cohortId)),
      );
      setCohorts(allCohorts || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadCatalog();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const handleEnroll = async (cohortId: string, price: Money) => {
    if (moneyToNumber(price) > 0) {
      // Registrar la solicitud de matrícula y coordinar el pago en efectivo.
      trackConversion("CHECKOUT_STARTED", { cohortId, metadata: { source: "dashboard_catalog" } });
      router.push(`/dashboard/checkout?cohortId=${cohortId}`);
    } else {
      // Matrícula gratuita: procesar directamente
      setEnrolling(cohortId);
      try {
        await fetchApi("/payments/checkout", {
          method: "POST",
          body: JSON.stringify({
            cohortId,
            method: "EFECTIVO",
            analyticsSessionId: getAnalyticsSessionId(),
            idempotencyKey: crypto.randomUUID(),
          }),
        });
        router.push("/dashboard/my-courses");
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, "Error al matricularse. Es posible que ya estés matriculado o la edición esté llena."));
        setEnrolling(null);
      }
    }
  };

  const filteredCohorts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return cohorts.filter((cohort) => {
      const matchesSearch = !normalizedSearch || `${cohort.name} ${cohort.course?.name || ""}`.toLowerCase().includes(normalizedSearch);
      const matchesLevel = level === "ALL" || cohort.course?.level === level;
      const amount = moneyToNumber(cohort.price);
      const matchesPrice = price === "ALL" || (price === "FREE" ? amount === 0 : amount > 0);
      return matchesSearch && matchesLevel && matchesPrice;
    });
  }, [cohorts, level, price, search]);

  if (loading) {
    return (
      <div role="status" aria-label="Cargando cursos disponibles" aria-busy="true" className="space-y-6">
        <span className="sr-only">Cargando cursos disponibles…</span>
        <div aria-hidden="true" className="space-y-2">
          <div className="shimmer-loading h-7 w-56 rounded-lg" />
          <div className="shimmer-loading h-4 w-96 max-w-full rounded-md" />
        </div>
        <div aria-hidden="true" className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, idx) => (
            <div key={idx} className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="shimmer-loading h-44 w-full" />
              <div className="space-y-3 p-5">
                <div className="shimmer-loading h-5 w-28 rounded-full" />
                <div className="shimmer-loading h-5 w-3/4 rounded-md" />
                <div className="shimmer-loading h-12 rounded-xl" />
                <div className="shimmer-loading h-10 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Cursos disponibles" description="Explora las clases disponibles y matricúlate en el programa que mejor se adapte a tus objetivos." />

      {cohorts.length === 0 ? (
        <EmptyState icon={<BookOpen className="h-6 w-6" />} title="No hay clases abiertas" description="El administrador aún no ha abierto ninguna edición para matrícula. Vuelve más tarde." />
      ) : (
        <>
          <div className="rounded-2xl border border-border/50 bg-card p-4 glass">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por curso o edición..." className="pl-9" aria-label="Buscar cursos" /></div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><SlidersHorizontal className="h-4 w-4" /><span className="hidden sm:inline">Filtrar:</span></div>
              <select value={level} onChange={(event) => setLevel(event.target.value)} className="rounded-md border border-input bg-background px-3 py-2 text-sm" aria-label="Filtrar por nivel"><option value="ALL">Todos los niveles</option><option value="BEGINNER">Desde cero</option><option value="INTERMEDIATE">Intermedio</option><option value="ADVANCED">Avanzado</option></select>
              <select value={price} onChange={(event) => setPrice(event.target.value)} className="rounded-md border border-input bg-background px-3 py-2 text-sm" aria-label="Filtrar por precio"><option value="ALL">Todos los precios</option><option value="FREE">Gratis</option><option value="PAID">De pago</option></select>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Mostrando {filteredCohorts.length} de {cohorts.length} ediciones disponibles.</p>
          </div>

          {filteredCohorts.length === 0 ? <EmptyState icon={<Search className="h-6 w-6" />} title="No encontramos coincidencias" description="Prueba con otro término o limpia los filtros." /> : <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filteredCohorts.map((cls) => {
            const isEnrolled = enrolledIds.has(cls.id);
            const isFull = cls.enrolledCount >= cls.maxCapacity;
            const meta = parseCohortMeta(cls.name, cls.course?.name);
            const levelText = (cls.course?.level && LEVEL_LABELS[cls.course.level]) || cls.course?.level || "Programa Oficial";
            const priceAmount = moneyToNumber(cls.price);
            const pricing = getCohortPricing(cls);
            const seatsLeft = getCohortSeats(cls);
            const isHighlighted = !isEnrolled && !isFull && Boolean(pricing.discountActive || (seatsLeft !== null && seatsLeft <= 5) || isCohortStartingSoon(cls));
            const teacherNames = cls.teachers?.map((t: User) => `${t.firstName || ""} ${t.lastName}`.trim()).join(", ") || "Por asignar";
            const codePill = [meta.code || cls.course?.code, cls.course?.durationHours ? `${cls.course.durationHours} HORAS` : null]
              .filter(Boolean)
              .join(" · ") || levelText.toUpperCase();

            return (
              <ProgramCard
                key={cls.id}
                course={cls.course}
                cohort={cls}
                title={cls.course?.name || cls.name}
                description={cls.course?.description || `Edición activa: ${meta.group}`}
                imageUrl={getCohortImageUrl(cls)}
                codeBadge={codePill}
                stackLine={
                  cls.course?.whatYouWillLearn
                    ? undefined
                    : [meta.group, levelText, cls.modality === "ONLINE" ? "Clases en vivo" : cls.modality]
                        .filter(Boolean)
                        .join(" · ")
                }
                highlighted={isHighlighted}
                levelLabel={levelText}
                extraRows={[{ label: "Docente", value: teacherNames }]}
                actionNode={
                  isEnrolled ? (
                    <Button size="sm" className="min-h-10 rounded-xl" variant="secondary" disabled>
                      <CheckCircle2 className="mr-1.5 h-4 w-4" /> Matriculado
                    </Button>
                  ) : isFull ? (
                    <Button size="sm" className="min-h-10 rounded-xl" variant="outline" disabled>
                      Agotado
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className={`min-h-10 cursor-pointer gap-1.5 rounded-xl px-4 font-semibold shadow-xs ${
                        isHighlighted
                          ? "bg-[var(--enrollment)] text-white hover:bg-[var(--enrollment-hover)]"
                          : "bg-[#0C1424] text-white hover:bg-[#17233B] dark:bg-primary dark:text-primary-foreground"
                      }`}
                      onClick={() => handleEnroll(cls.id, cls.price)}
                      disabled={enrolling === cls.id}
                    >
                      {enrolling === cls.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      <span>{priceAmount > 0 ? "Inscribirme" : "Matricularme"}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )
                }
              />
            );
          })}
        </div>}
        </>
      )}
    </div>
  );
}
