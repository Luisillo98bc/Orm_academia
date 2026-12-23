"use client";

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { CourseComparison } from "@/components/course-comparison";
import { SectionSkeleton } from "@/components/dashboard/data-section";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, Search, SlidersHorizontal, Users, X } from "lucide-react";
import { PublicProgramFacts } from "@/components/public-program-facts";
import { usePublicBrand } from "@/components/brand-logo";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { Button } from "@/components/ui/button";
import { AcademicAreaBadge } from "@/components/ui/academic-accent";
import { Input } from "@/components/ui/input";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import { courseCampaignHref, getSocialSourceLabel } from "@/lib/course-campaign";
import { subscribeLiveSync } from "@/lib/live-sync";
import { getCohortPricing } from "@/lib/money";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";
import { trackConversion } from "@/lib/analytics";
import { courseAudienceLabel } from "@/lib/course-audience";
import { cohortModalityLabel, normalizeCohortModality } from "@/lib/cohort-modality";
import { getMediaUrl } from "@/lib/media";
import { getProgramProject } from "@/lib/program-projects";
import { getAcademicArea } from "@/lib/academic-colors";
import { usePanelDismissal } from "@/lib/use-panel-dismissal";
import type { Cohort, Course } from "@/types/domain";

function levelLabel(level?: string) {
  return ({ BEGINNER: "Desde cero", INTERMEDIATE: "Intermedio", ADVANCED: "Avanzado" } as Record<string, string>)[level || ""] || "Programa";
}

const CATALOG_PARAMS_EVENT = "academy:catalog-params";
function subscribeParams(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CATALOG_PARAMS_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CATALOG_PARAMS_EVENT, onChange);
  };
}
function readParams() {
  return window.location.search.replace(/^\?/, "");
}

function PublicCoursesPage() {
  const searchParams = useSearchParams();
  const brand = usePublicBrand();
  const whatsappNumber = admissionsWhatsAppNumber(brand?.whatsappNumber);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanel = useRef<HTMLFormElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  usePanelDismissal({
    open: filtersOpen,
    panel: filterPanel,
    trigger: filterButton,
    media: "(max-width: 39.999rem)",
    onClose: () => setFiltersOpen(false),
  });
  const paramSnapshot = useSyncExternalStore(subscribeParams, readParams, () => searchParams.toString());
  const activeParams = useMemo(() => new URLSearchParams(paramSnapshot), [paramSnapshot]);
  const query = activeParams.get("q") || "";
  const campaignSource = getSocialSourceLabel(activeParams.get("utm_source")) ?? null;
  const valid = (key: string, values: string[], fallback = "ALL") =>
    values.includes(activeParams.get(key) || "") ? activeParams.get(key)! : fallback;
  const level = valid("level", ["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
  const areas = useMemo(() => [...new Set(courses.flatMap(course => {
    const area = course.isPublished === false ? undefined : getAcademicArea(course.name);
    return area ? [area.label] : [];
  }))].sort((a, b) => a.localeCompare(b, "es")), [courses]);
  const area = valid("area", areas);
  const price = valid("price", ["FREE", "PAID"]);
  const modality = valid("modality", ["ONLINE", "PRESENCIAL", "HIBRIDA"]);
  const start = valid("start", ["SOON", "NEXT", "LATER"]);
  const sortBy = valid("sort", ["START_ASC", "PRICE_ASC", "DURATION_DESC"], "START_ASC");
  const selectedIds = [...new Set((activeParams.get("compare") || "").split(",").filter((id) => courses.some((course) => course.id === id)))].slice(0, 3);
  const changeParams = (changes: Record<string, string>) => {
    const currentRaw = typeof window !== "undefined" ? window.location.search.replace(/^\?/, "") : activeParams.toString();
    const params = new URLSearchParams(currentRaw);
    Object.entries(changes).forEach(([key, value]) => {
      if (!value || value === "ALL" || (key === "sort" && value === "START_ASC")) params.delete(key);
      else params.set(key, value);
    });
    const nextString = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${nextString ? `?${nextString}` : ""}${window.location.hash}`);
    window.dispatchEvent(new Event(CATALOG_PARAMS_EVENT));
  };
  const [showAllCohorts, setShowAllCohorts] = useState(false);
  const [today] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;
    const loadCatalog = (force = false) => {
      Promise.allSettled([
        fetchCatalogApi<Course[]>("/academic/public/courses", "courses", { force }),
        fetchCatalogApi<Cohort[]>("/academic/public/cohorts", "cohorts", { force }),
      ])
        .then(([courseResult, cohortResult]) => {
          if (!mounted) return;
          const coursesLoaded = courseResult.status === "fulfilled";
          const cohortsLoaded = cohortResult.status === "fulfilled";
          if (coursesLoaded) setCourses(Array.isArray(courseResult.value) ? courseResult.value : []);
          if (cohortsLoaded) setCohorts(Array.isArray(cohortResult.value) ? cohortResult.value : []);
          if (!coursesLoaded && !cohortsLoaded && !force) {
            setLoadError("No pudimos conectar con el catálogo. Revisa tu conexión e inténtalo nuevamente.");
          } else if ((!coursesLoaded || !cohortsLoaded) && !force) {
            setLoadError("El catálogo está parcialmente disponible. Algunas ediciones pueden tardar en aparecer.");
          } else if (coursesLoaded && cohortsLoaded) {
            setLoadError("");
          }
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };

    loadCatalog(false);
    const unsubscribe = subscribeLiveSync(() => loadCatalog(true), {
      scopes: ["courses", "cohorts"],
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const openCohorts = useMemo(
    () => cohorts
      .filter((cohort) => cohort.isActive && new Date(cohort.endDate).getTime() >= today)
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()),
    [cohorts, today],
  );

  const matchingCohorts = useMemo(() => openCohorts.filter((cohort) => {
    if (price !== "ALL") {
      const amount = getCohortPricing(cohort).finalPrice;
      if (price === "FREE" ? amount !== 0 : amount <= 0) return false;
    }
    if (modality !== "ALL" && normalizeCohortModality(cohort.modality) !== modality) return false;
    if (start === "ALL") return true;
    const daysUntilStart = (new Date(cohort.startDate).getTime() - today) / 86_400_000;
    return daysUntilStart >= 0 && (start === "SOON" ? daysUntilStart <= 30 : start === "NEXT" ? daysUntilStart <= 90 : daysUntilStart > 90);
  }), [modality, openCohorts, price, start, today]);

  const courseItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const filtersEditions = price !== "ALL" || modality !== "ALL" || start !== "ALL";
    return courses
      // The public endpoint already excludes unpublished/deleted courses and
      // intentionally omits the administrative flag from its payload.
      .filter((course) => course.isPublished !== false)
      .map((course) => {
        const courseCohorts = matchingCohorts.filter((cohort) => cohort.courseId === course.id);
        return { course, nextCohort: courseCohorts.find((cohort) => new Date(cohort.startDate).getTime() >= today) ?? courseCohorts[0] };
      })
      .filter(({ course, nextCohort }) => {
        const matchesQuery = !normalizedQuery || `${course.name} ${course.description || ""}`.toLowerCase().includes(normalizedQuery);
        const matchesLevel = level === "ALL" || course.level === level;
        const matchesArea = area === "ALL" || getAcademicArea(course.name)?.label === area;
        return matchesQuery && matchesLevel && matchesArea && (!filtersEditions || Boolean(nextCohort));
      })
      .sort((a, b) => {
        if (sortBy === "PRICE_ASC") {
          const priceA = a.nextCohort ? getCohortPricing(a.nextCohort).finalPrice * Math.max(1, a.nextCohort.installments ?? 1) : Number.MAX_SAFE_INTEGER;
          const priceB = b.nextCohort ? getCohortPricing(b.nextCohort).finalPrice * Math.max(1, b.nextCohort.installments ?? 1) : Number.MAX_SAFE_INTEGER;
          return priceA - priceB;
        }
        if (sortBy === "DURATION_DESC") {
          return (b.course.durationHours || 0) - (a.course.durationHours || 0);
        }
        const startA = a.nextCohort ? new Date(a.nextCohort.startDate).getTime() : Number.MAX_SAFE_INTEGER;
        const startB = b.nextCohort ? new Date(b.nextCohort.startDate).getTime() : Number.MAX_SAFE_INTEGER;
        return startA - startB;
      });
  }, [area, courses, level, matchingCohorts, modality, price, query, sortBy, start, today]);

  const listedCourseIds = new Set(courseItems.map(({ course }) => course.id));
  const listedCohorts = query.trim() || level !== "ALL" || area !== "ALL"
    ? matchingCohorts.filter((cohort) => listedCourseIds.has(cohort.courseId))
    : matchingCohorts;
  const visibleCohorts = showAllCohorts ? listedCohorts : listedCohorts.slice(0, 6);

  const activeFilterCount = [area, level, price, modality, start].filter(value => value !== "ALL").length;
  const hasFilters = Boolean(query || activeFilterCount);
  const clearFilters = () => changeParams({ q: "", area: "", level: "", price: "", modality: "", start: "", sort: "" });
  const comparisonItems = selectedIds.flatMap((id) => {
    const course = courses.find((item) => item.id === id);
    const selectedEdition = courseItems.find((item) => item.course.id === id)?.nextCohort;
    return course ? [{ course, cohort: selectedEdition ?? openCohorts.find((cohort) => cohort.courseId === id) }] : [];
  });

  if (loading) {
    return (
      <div className="programs-page min-h-screen bg-background pb-20" aria-busy="true" aria-label="Cargando programas">
        <section className="border-b border-border bg-brand-ink py-6 text-white sm:py-12 lg:py-16">
          <div className="public-content animate-pulse space-y-4">
            <div className="h-3.5 w-36 rounded-full bg-white/15" />
            <div className="h-11 max-w-2xl rounded-xl bg-white/15" />
            <div className="h-5 max-w-xl rounded-lg bg-white/10" />
            <div className="mt-6 h-16 rounded-2xl bg-white/10" />
          </div>
        </section>
        <section className="py-12">
          <div className="public-content grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => <div key={index} className="h-96 animate-pulse rounded-2xl bg-card" />)}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="programs-page min-h-screen bg-[var(--public-warm-surface)] pb-20">
      <section className="border-b border-border bg-brand-ink py-5 text-white sm:py-10">
        <div className="public-content">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              Cursos en vivo
            </h1>
            {whatsappNumber && (
              <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent("Hola, quisiera orientación para elegir un curso.")}`} target="_blank" rel="noreferrer" aria-label="Contactar por WhatsApp con un asesor" onClick={() => trackConversion("WHATSAPP_CLICK", { metadata: { placement: "catalog_heading" } })} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-xs font-semibold text-white hover:underline md:hidden">
                <WhatsAppLogo className="size-5" /> Asesoría
              </a>
            )}
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--on-hero)]/80 sm:text-base">Programación, robótica, datos y diseño con docentes en vivo.</p>

          <form ref={filterPanel} onSubmit={(event) => event.preventDefault()} role="search" aria-label="Buscar y filtrar programas" className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border border-border/80 bg-card p-2 sm:mt-6 sm:grid-cols-3 sm:p-3 xl:grid-cols-[1.45fr_repeat(5,minmax(0,1fr))]">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => changeParams({ q: event.target.value })}
                placeholder="Buscar cursos"
                className="h-11 rounded-xl border-input bg-background pl-9 text-foreground"
                aria-label="Buscar programas"
              />
            </div>
            <Button ref={filterButton} type="button" variant="outline" aria-expanded={filtersOpen} aria-controls="catalog-filters" className="h-11 gap-1.5 px-2.5 text-foreground sm:hidden" onClick={() => setFiltersOpen((previous) => !previous)}>
              <SlidersHorizontal className="h-4 w-4" />Filtros{activeFilterCount > 0 && ` (${activeFilterCount})`}
            </Button>
            <div id="catalog-filters" className={filtersOpen ? "col-span-2 grid gap-2 sm:contents" : "hidden sm:contents"}>
            {areas.length > 0 && <select value={area} onChange={(event) => changeParams({ area: event.target.value })} className="h-11 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground" aria-label="Filtrar por área"><option value="ALL">Todas las áreas</option>{areas.map(label => <option key={label} value={label}>{label}</option>)}</select>}
            <select value={level} onChange={(event) => changeParams({ level: event.target.value })} className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground" aria-label="Filtrar por nivel"><option value="ALL">Todos los niveles</option><option value="BEGINNER">Desde cero</option><option value="INTERMEDIATE">Intermedio</option><option value="ADVANCED">Avanzado</option></select>
            <select value={price} onChange={(event) => changeParams({ price: event.target.value })} className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground" aria-label="Filtrar por precio"><option value="ALL">Todos los precios</option><option value="FREE">Gratis</option><option value="PAID">De pago</option></select>
            <select value={modality} onChange={(event) => changeParams({ modality: event.target.value })} className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground" aria-label="Filtrar por modalidad"><option value="ALL">Todas las modalidades</option><option value="ONLINE">En línea</option><option value="PRESENCIAL">Presencial</option><option value="HIBRIDA">Híbrida</option></select>
            <select value={start} onChange={(event) => changeParams({ start: event.target.value })} className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground" aria-label="Filtrar por fecha de inicio"><option value="ALL">Cualquier inicio</option><option value="SOON">Inicia en 30 días</option><option value="NEXT">Inicia en 90 días</option><option value="LATER">Más adelante</option></select>
            </div>
            {hasFilters && <Button type="button" variant="ghost" onClick={clearFilters} className="col-span-full justify-center gap-2 text-primary hover:bg-primary/10">Limpiar filtros <X className="h-4 w-4" aria-hidden="true" /></Button>}
          </form>
        </div>
      </section>

      {loadError && (
        <section className="pt-8" aria-label="Estado del catálogo">
          <div role="alert" className="public-content flex flex-col gap-3 rounded-xl border border-[var(--warning-foreground)]/25 bg-[var(--warning)] px-4 py-4 text-sm text-[var(--warning-foreground)] sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError}</span>
            <Button type="button" variant="outline" onClick={() => window.location.reload()} className="shrink-0 border-[var(--warning-foreground)]/30 bg-background/40 text-[var(--warning-foreground)] hover:bg-background/70">Reintentar</Button>
          </div>
        </section>
      )}

      <section className="py-5 lg:py-12">
        <div className="public-content">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-muted-foreground" aria-live="polite">
                {courseItems.length} {courseItems.length === 1 ? "programa" : "programas"}
              </span>
            </div>
            <select
              value={sortBy}
              onChange={(event) => changeParams({ sort: event.target.value })}
              className="h-10 rounded-xl border border-input bg-card px-3.5 text-xs font-semibold text-foreground"
              aria-label="Ordenar programas"
            >
              <option value="START_ASC">Ordenar: Próximo inicio</option>
              <option value="PRICE_ASC">Ordenar: Menor inversión</option>
              <option value="DURATION_DESC">Ordenar: Mayor duración</option>
            </select>
          </div>

          {comparisonItems.length > 0 && <CourseComparison items={comparisonItems} clear={() => changeParams({ compare: "" })} />}

          {courseItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center text-sm text-muted-foreground">
              <Search className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
              <p className="mt-4 font-semibold text-foreground">{loadError ? "No pudimos consultar los programas disponibles." : "No encontramos programas con esos filtros."}</p>
              <p className="mt-1">{loadError ? "Usa Reintentar para volver a consultar el catálogo." : "Prueba con otra búsqueda o limpia los filtros para ver todo el catálogo."}</p>
              {hasFilters && <Button type="button" variant="outline" onClick={clearFilters} className="mt-5 gap-2"><X className="h-4 w-4" aria-hidden="true" /> Limpiar filtros</Button>}
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {courseItems.map(({ course, nextCohort }, index) => {
                const project = getProgramProject(course.code);
                const imageUrl = getMediaUrl(course.imageUrl || nextCohort?.imageUrl || project?.imageUrl);
                const audience = courseAudienceLabel(course.targetAudience || nextCohort?.course?.targetAudience);
                const isSelected = selectedIds.includes(course.id);
                return (
                  <article key={course.id} className="public-program-card group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-colors hover:border-primary/40">
                    <div className="relative aspect-video overflow-hidden bg-muted">
                      {imageUrl ? (
                        <Image
                          unoptimized={!imageUrl.startsWith("/course-images/")}
                          fill
                          loading={index === 0 ? "eager" : "lazy"}
                          sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                          src={imageUrl}
                          alt={course.name}
                          className="object-cover"
                        />
                      ) : (
                        <div className="absolute inset-0 grid place-items-center" aria-hidden="true"><BookOpen className="size-10 text-primary" /></div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <AcademicAreaBadge courseName={course.name} className="mb-2" />
                      <h2 className="text-xl font-semibold leading-snug text-brand-ink dark:text-foreground">
                        {course.name}
                      </h2>
                      {(project || course.description) && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground public-desktop:text-base">{project?.summary || course.description}</p>}

                      <div className="mt-auto pt-4">
                        <PublicProgramFacts audience={audience} level={levelLabel(course.level)} cohort={nextCohort} project={project?.title} />
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground">
                          <input
                            type="checkbox"
                            aria-label={`Comparar ${course.name}`}
                            className="h-4 w-4 rounded border-input accent-primary"
                            checked={isSelected}
                            disabled={!isSelected && selectedIds.length >= 3}
                            onChange={(event) => changeParams({ compare: (event.target.checked ? [...selectedIds, course.id] : selectedIds.filter((id) => id !== course.id)).join(",") })}
                          />
                          <span>Comparar</span>
                        </label>
                        <Button asChild className="min-h-11 rounded-xl">
                          <Link href={courseCampaignHref(`/programas/${course.id}`, campaignSource)}>
                            Ver programa <ArrowRight className="size-4" aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {comparisonItems.length === 0 && <div className="mt-4"><CourseComparison items={comparisonItems} clear={() => changeParams({ compare: "" })} /></div>}
        </div>
      </section>

      <section id="ediciones" className="relative overflow-hidden border-t border-border bg-brand-ink py-16 text-white lg:py-20">
        <div className="public-content">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--hero-accent)]">Ediciones disponibles</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Fechas y cupos disponibles</h2>
            <p className="mt-3 text-base leading-7 text-[var(--on-hero)]/80">Compara cuándo empieza cada grupo en vivo, cuántas vacantes quedan y la inversión o cuotas.</p>
          </div>
          {listedCohorts.length === 0 ? (
            <div className="rounded-2xl border border-white/15 bg-white/5 p-8 text-center text-[var(--on-hero)]/80">
              <CalendarDays className="mx-auto h-9 w-9 text-[var(--hero-accent)]" aria-hidden="true" />
              <p className="mt-4 font-semibold text-white">{hasFilters ? "No hay ediciones que coincidan con los filtros." : "Pronto anunciaremos nuevas fechas."}</p>
              {!hasFilters && <p className="mt-1 text-sm">Déjanos tus datos en la página principal y te avisaremos cuando se abra una nueva edición.</p>}
            </div>
          ) : (
            <>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {visibleCohorts.map((cohort) => {
              const capacity = cohort.maxCapacity || cohort.maxStudents;
              const enrolled = cohort.enrolledCount ?? cohort.enrollmentCount ?? 0;
              const seats = capacity ? Math.max(capacity - enrolled, 0) : null;
              const occupancy = capacity ? Math.min((enrolled / capacity) * 100, 100) : 18;
              const course = cohort.course ?? courses.find(item => item.id === cohort.courseId);

              return (
                <article key={cohort.id} className="group flex flex-col rounded-2xl border border-border bg-card p-5 text-foreground transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary public-desktop:text-xs">Matrícula abierta</p>
                      <AcademicAreaBadge courseName={cohort.course?.name || cohort.courseName || cohort.name} className="mt-2" />
                      <p className="mt-2 line-clamp-1 text-sm font-semibold text-muted-foreground">{cohort.course?.name || "Programa académico"}</p>
                      <h3 className="mt-1 line-clamp-2 text-lg font-bold leading-6 text-foreground">{cohort.name}</h3>
                    </div>
                  </div>

                  <div className="mt-4">
                    <PublicProgramFacts cohort={cohort} audience={courseAudienceLabel(course?.targetAudience)} level={levelLabel(course?.level)} project={getProgramProject(course?.code)?.title} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-primary" />{seats === null ? "Cupos limitados" : `${seats} cupos libres`}</span>
                    <span>{cohortModalityLabel(cohort.modality)}</span>
                    {course?.durationHours ? <span>{course.durationHours} h</span> : null}
                  </div>

                  <div className="mt-5">
                    <div className="flex justify-between text-[11px] font-medium text-muted-foreground public-desktop:text-xs"><span>Ocupación</span><span>{enrolled}/{capacity || "—"} cupos</span></div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-[var(--ease-out)]" style={{ width: `${occupancy}%` }} /></div>
                  </div>

                  <Button asChild className="mt-5 w-full gap-2 rounded-xl bg-primary font-semibold text-primary-foreground hover:bg-primary/90"><Link href={courseCampaignHref(`/cohorts/${cohort.id}`, campaignSource, true)} aria-label={`Ver edición ${cohort.name}`}>{campaignSource ? "Ver edición" : "Ver edición y matricularme"} <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
                </article>
              );
            })}
            </div>
            {listedCohorts.length > 6 && (
              <div className="mt-8 flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/5 px-5 py-4 text-center sm:flex-row sm:text-left">
                <p className="text-sm text-[var(--on-hero)]/80">{showAllCohorts ? "Estás viendo todas las ediciones disponibles." : `Hay ${listedCohorts.length - 6} ediciones más para comparar.`}</p>
                <Button type="button" variant="outline" onClick={() => setShowAllCohorts((value) => !value)} className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                  {showAllCohorts ? "Mostrar menos" : "Ver todas las ediciones"}
                </Button>
              </div>
            )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default function CoursesPage() {
  return <Suspense fallback={<SectionSkeleton label="Cargando programas" />}><PublicCoursesPage /></Suspense>;
}
