"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronDown, Clock3, HelpCircle, Star, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AcademicAreaBadge } from "@/components/ui/academic-accent";
import { BrochureModal } from "@/components/brochure-modal";
import { CourseOutlineButton } from "@/components/course-outline-button";
import { RecoveryScreen } from "@/components/system/recovery-screen";
import { ProgramEditionSummary } from "@/components/program-edition-summary";
import { ProgramProjectPreview } from "@/components/program-project-preview";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { fetchApi } from "@/lib/api";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import { cohortInquiryHref, courseCampaignHref } from "@/lib/course-campaign";
import { subscribeLiveSync } from "@/lib/live-sync";
import { getMediaUrl } from "@/lib/media";
import { courseAudienceLabel } from "@/lib/course-audience";
import { formatCourseDate } from "@/lib/course-date";
import { cohortModalityLabel } from "@/lib/cohort-modality";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";
import { trackConversion } from "@/lib/analytics";
import { getProgramProject } from "@/lib/program-projects";
import { formatModuleLabel } from "@/lib/syllabus-labels";
import type { Cohort, Course, SyllabusModule } from "@/types/domain";

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "Desde cero",
  INTERMEDIATE: "Intermedio",
  ADVANCED: "Avanzado",
};

function formatDate(value: string) {
  return formatCourseDate(value, "long");
}

export default function PublicProgramPage() {
  return (
    <Suspense fallback={<p className="p-6 text-muted-foreground">Cargando programa…</p>}>
      <ProgramDetails />
    </Suspense>
  );
}

function ProgramDetails() {
  const campaignSource = useSearchParams().get("utm_source");
  const routeParams = useParams<{ id?: string }>();
  const [course, setCourse] = useState<Course | null>(null);
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [modules, setModules] = useState<SyllabusModule[]>([]);
  const [testimonials, setTestimonials] = useState<Array<{ score: number; comment: string; author: string }>>([]);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [brochureOpen, setBrochureOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = routeParams.id;
    if (!id) return;
    let mounted = true;

    const loadProgram = (force = false) => {
      Promise.allSettled([
        fetchCatalogApi<Course[]>("/academic/public/courses", "courses", { force }),
        fetchCatalogApi<Cohort[]>("/academic/public/cohorts", "cohorts", { force }),
        fetchCatalogApi<{ whatsappNumber?: string }>("/settings/public", "settings", { force }),
      ])
        .then(async ([courseResult, cohortResult, settingsResult]) => {
          if (!mounted) return;
          const courseData = courseResult.status === "fulfilled" && Array.isArray(courseResult.value) ? courseResult.value : [];
          const cohortData = cohortResult.status === "fulfilled" && Array.isArray(cohortResult.value) ? cohortResult.value : [];
          setAllCourses(courseData);
          const programCohorts = cohortData.filter((item) => item.courseId === id).sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
          setCourse(courseData.find((item) => item.id === id) || null);
          setCohorts(programCohorts);
          trackConversion("LANDING_VIEW", { metadata: { source: "program_detail", courseId: id } });
          if (programCohorts[0]) {
            trackConversion("PROGRAM_VIEW", { cohortId: programCohorts[0].id, metadata: { source: "program_detail", courseId: id } });
          }
          if (settingsResult.status === "fulfilled") setWhatsappNumber(admissionsWhatsAppNumber(settingsResult.value?.whatsappNumber));
          if (programCohorts[0]) {
            try {
              const publicModules = await fetchApi(`/academic/cohorts/public/${programCohorts[0].id}/modules`);
              if (mounted) setModules(Array.isArray(publicModules) ? publicModules : []);
            } catch {
              if (mounted) setModules([]);
            }
          }
          try {
            const publishedTestimonials = await fetchApi(`/academic/public/courses/${id}/testimonials`);
            if (mounted) setTestimonials(Array.isArray(publishedTestimonials) ? publishedTestimonials : []);
          } catch {
            if (mounted) setTestimonials([]);
          }
          if (!force && (courseResult.status === "rejected" || cohortResult.status === "rejected")) {
            setError("No pudimos cargar toda la información del programa.");
          }
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };

    loadProgram(false);
    const unsubscribe = subscribeLiveSync(() => loadProgram(true), {
      scopes: ["courses", "cohorts", "settings"],
      includeBranding: true,
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [routeParams.id]);

  const learningItems = useMemo(
    () => course?.whatYouWillLearn?.split("\n").map((item) => item.trim()).filter(Boolean) || [],
    [course?.whatYouWillLearn],
  );

  if (loading) {
    return (
      <div className="public-content space-y-8 py-12">
        <div className="shimmer-loading h-64 rounded-2xl border border-border/60" />
        <div className="grid gap-8 lg:grid-cols-[1fr_420px]">
          <div className="shimmer-loading h-96 rounded-2xl border border-border/60" />
          <div className="shimmer-loading h-80 rounded-2xl border border-border/60" />
        </div>
      </div>
    );
  }

  if (!course) {
    return <RecoveryScreen kind="not-found" compact reference={typeof routeParams.id === "string" ? routeParams.id : undefined} />;
  }

  const project = getProgramProject(course.code);
  const imageUrl = getMediaUrl(course.imageUrl || cohorts[0]?.imageUrl || project?.imageUrl);
  const durationLabel = course.durationHours > 0 ? `${course.durationHours} horas` : "Duración por definir";
  const levelLabel = LEVEL_LABELS[course.level] || course.level;
  const audience = courseAudienceLabel(course.targetAudience);
  const nextEdition = cohorts[0];
  const onlyEdition = cohorts.length === 1 ? nextEdition : undefined;
  const enrollmentHref = onlyEdition ? courseCampaignHref(`/checkout/${onlyEdition.id}`, campaignSource) : null;
  const inquiryHref = nextEdition ? cohortInquiryHref(nextEdition.id, campaignSource) : null;
  const whatsappHref = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hola, quiero información sobre ${course.name}`)}` : null;
  const recommendedCourses = allCourses.filter((item) => item.id !== course.id && item.level === course.level).slice(0, 3);
  const targetCohort: Cohort = cohorts[0] || {
    id: "",
    courseId: course.id,
    name: "Próxima edición",
    course,
    startDate: new Date().toISOString(),
    endDate: new Date().toISOString(),
    price: "0",
    maxStudents: 30,
    enrollmentCount: 0,
    isActive: true,
  };
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.name,
    description: course.description || course.name,
    educationalLevel: levelLabel,
    provider: {
      "@type": "EducationalOrganization",
      name: "VALTEKIA ACADEMY",
    },
  };

  return (
    <div className="program-page min-h-screen bg-[var(--public-warm-surface)] pb-24 lg:pb-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <section className="border-b border-border py-6 lg:py-12">
        <div className="public-content">
          <Link href={courseCampaignHref("/cursos", campaignSource)} className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Volver a programas</Link>
          <div className="mt-5 grid items-center gap-6 lg:mt-8 lg:grid-cols-[1.05fr_.95fr] lg:gap-10">
            <div>
              <AcademicAreaBadge courseName={course.name} />
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-brand-ink sm:text-5xl dark:text-foreground">{course.name}</h1>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
                {audience && <span className="font-semibold text-foreground">{audience}</span>}
                <span>{levelLabel}</span>
                <span>{durationLabel}</span>
              </div>
              {project && <p className="mt-4 font-semibold text-foreground">Proyecto final · {project.title}</p>}
              {(project || course.description) && <p className="mt-2 max-w-2xl text-base leading-7 text-muted-foreground">{project?.summary || course.description}</p>}
              {onlyEdition && <div className="mt-4"><ProgramEditionSummary cohort={onlyEdition} /></div>}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {enrollmentHref && <Button asChild variant="enrollment"><Link href={enrollmentHref}>Matricularme</Link></Button>}
                {inquiryHref && <Button asChild variant={onlyEdition ? "outline" : "default"} className="hidden lg:inline-flex"><Link href={inquiryHref}>Solicitar información</Link></Button>}
                {cohorts.length > 1 && <Button asChild variant="outline" className="gap-2"><a href="#ediciones-del-programa">Ver horarios y precios <ArrowRight aria-hidden="true" className="size-4" /></a></Button>}
                <CourseOutlineButton
                  url={course.publicOutlineUrl}
                  onFallback={() => setBrochureOpen(true)}
                  className="cursor-pointer gap-2 rounded-lg border-primary/30 text-primary hover:bg-primary/10"
                />
              </div>
            </div>
            {imageUrl && (
              <div className="relative aspect-video overflow-hidden rounded-2xl border border-border/60 bg-muted shadow-sm">
                <Image unoptimized={!imageUrl.startsWith("/course-images/")} fill sizes="(min-width: 1024px) 45vw, 100vw" src={imageUrl} alt={course.name} className="object-cover" />
              </div>
            )}
          </div>
        </div>
      </section>

      {error && <div role="alert" className="public-content mt-6 rounded-xl border border-[var(--warning-foreground)]/25 bg-[var(--warning)] px-4 py-3 text-sm text-[var(--warning-foreground)]">{error}</div>}

      <section className="public-content grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26.25rem)] lg:gap-10 lg:py-12">
        <aside id="ediciones-del-programa" className="h-fit min-w-0 scroll-mt-24 rounded-2xl border border-border/60 bg-card p-4 shadow-sm sm:p-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
          <h2 className="text-2xl font-semibold text-brand-ink dark:text-foreground">{onlyEdition ? "Detalles de la edición" : "Horarios y precios"}</h2>
          <div className="mt-4 space-y-4">
            {cohorts.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No hay ediciones abiertas en este momento.</p>
            ) : cohorts.map((cohort) => {
              const capacity = cohort.maxCapacity || cohort.maxStudents;
              const seats = capacity ? Math.max(capacity - (cohort.enrolledCount ?? cohort.enrollmentCount ?? 0), 0) : null;
              const teacher = cohort.teachers?.[0];
              const modality = cohortModalityLabel(cohort.modality);
              return (
                <article key={cohort.id} className="rounded-xl border border-border/60 p-3 sm:p-4">
                  <h3 className="font-semibold">{cohort.name}</h3>
                  {!onlyEdition && <div className="mt-3"><ProgramEditionSummary cohort={cohort} /></div>}
                  <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <li className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0 text-primary" aria-hidden="true" />Finaliza el {formatDate(cohort.endDate)}</li>
                    <li className="flex items-center gap-2"><Clock3 className="size-4 shrink-0 text-primary" aria-hidden="true" />{modality}</li>
                    {seats !== null && <li className="flex items-center gap-2"><Users className="size-4 shrink-0 text-primary" aria-hidden="true" />{seats === 0 ? "Cupos agotados" : `${seats} cupos disponibles`}</li>}
                    {teacher && <li>Docente · {teacher.firstName} {teacher.lastName}</li>}
                  </ul>
                  <Button asChild className="mt-4 w-full gap-2" variant="outline">
                    <Link href={courseCampaignHref(`/cohorts/${cohort.id}`, campaignSource, true)}>Ver edición <ArrowRight className="size-4" aria-hidden="true" /></Link>
                  </Button>
                </article>
              );
            })}
          </div>
          {whatsappHref && <a href={whatsappHref} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"><WhatsAppLogo className="size-5" />Consultar por WhatsApp</a>}
        </aside>
        <div className="min-w-0 space-y-10 lg:col-start-1 lg:row-start-1">
          <ProgramProjectPreview code={course.code} />
          {project && course.description && <div><h2 className="text-2xl font-semibold">Sobre el programa</h2><p className="mt-4 leading-7 text-muted-foreground">{course.description}</p></div>}
          {learningItems.length > 0 && <div><h2 className="text-2xl font-semibold">Lo que aprenderás</h2><ul className="mt-5 grid gap-3 sm:grid-cols-2">{learningItems.map((item) => <li key={item} className="flex gap-2 text-sm leading-6 text-muted-foreground"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-primary" />{item}</li>)}</ul></div>}
          {course.requirements && <div><h2 className="text-2xl font-semibold">Requisitos</h2><p className="mt-4 whitespace-pre-line leading-7 text-muted-foreground">{course.requirements}</p></div>}
          <div className="space-y-3">
            <h2 className="text-2xl font-semibold">Acompañamiento y certificación</h2>
            <p className="leading-7 text-muted-foreground">El aula organiza las guías, las prácticas y las entregas por semana. Durante las sesiones en vivo, el docente resuelve dudas y orienta el proyecto.</p>
            {project && <p className="leading-7 text-muted-foreground">Para obtener el certificado, el estudiante debe cumplir los requisitos de asistencia y evaluación del programa y presentar su proyecto final. El certificado emitido se puede verificar con un código QR.</p>}
          </div>
          <section aria-labelledby="program-syllabus-title">
            <div className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-primary" /><h2 id="program-syllabus-title" className="text-2xl font-semibold">Temario del programa</h2></div>
            {modules.length > 0 ? (
              <ol className="mt-4 space-y-2">
                {modules.map((module, index) => {
                  const label = formatModuleLabel(module, index, modules);
                  return (
                  <li key={module.id} className={`rounded-xl border bg-card ${label.isIntro ? "border-[var(--signal)]/35" : "border-border/60"}`}>
                    {module.description ? (
                      <details className="group">
                        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                          <span>
                            <span className={`mr-1.5 text-xs font-bold uppercase tracking-wide ${label.isIntro ? "text-[var(--signal-text)]" : "text-primary"}`}>{label.publicPrefix} ·</span>
                            {module.title}
                          </span>
                          <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
                        </summary>
                        <p className="whitespace-pre-line border-t border-border/60 px-4 py-3 text-sm leading-6 text-muted-foreground">{module.description}</p>
                      </details>
                    ) : (
                      <p className="px-4 py-3 font-semibold">{label.publicPrefix} · {module.title}</p>
                    )}
                  </li>
                  );
                })}
              </ol>
            ) : <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">El temario detallado se publicará con la primera edición disponible.</p>}
          </section>
          <div>
            <div className="flex items-center gap-2"><Star className="h-5 w-5 text-primary" /><h2 className="text-2xl font-semibold">Experiencias de estudiantes</h2></div>
            {testimonials.length > 0 ? <div className="mt-5 grid gap-3 sm:grid-cols-2">{testimonials.map((testimonial, index) => <blockquote key={`${testimonial.author}-${index}`} className="rounded-xl border border-border/60 bg-card p-4"><div className="flex items-center gap-1 text-amber-500" aria-label={`${testimonial.score} de 5 estrellas`}>{Array.from({ length: testimonial.score }).map((_, starIndex) => <Star key={starIndex} className="h-4 w-4 fill-current" />)}</div><p className="mt-3 text-sm leading-6 text-muted-foreground">“{testimonial.comment}”</p><cite className="mt-3 block text-xs font-semibold not-italic">{testimonial.author}</cite></blockquote>)}</div> : <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Todavía no hay testimonios publicados para este programa.</p>}
          </div>
          {recommendedCourses.length > 0 && <div><h2 className="text-2xl font-semibold">También podría interesarte</h2><p className="mt-2 text-sm text-muted-foreground">Programas del mismo nivel para continuar tu ruta.</p><div className="mt-5 grid gap-3 sm:grid-cols-3">{recommendedCourses.map((recommended) => <Link key={recommended.id} href={`/programas/${recommended.id}`} className="rounded-xl border border-border/60 bg-card p-4 transition hover:border-primary/50"><p className="font-semibold">{recommended.name}</p><p className="mt-2 text-xs text-muted-foreground">{LEVEL_LABELS[recommended.level] || recommended.level}</p></Link>)}</div></div>}
          <div>
            <div className="flex items-center gap-2"><HelpCircle className="h-5 w-5 text-primary" /><h2 className="text-2xl font-semibold">Preguntas frecuentes</h2></div>
            <div className="mt-5 space-y-3 text-sm"><details className="rounded-xl border border-border/60 p-4"><summary className="cursor-pointer font-semibold">¿Qué edición debo elegir?</summary><p className="mt-2 text-muted-foreground">Elige la fecha y horario que mejor se adapte a ti. Todas las ediciones pertenecen a este mismo programa.</p></details><details className="rounded-xl border border-border/60 p-4"><summary className="cursor-pointer font-semibold">¿Qué incluye la matrícula?</summary><p className="mt-2 text-muted-foreground">Incluye acceso al aula virtual, materiales, sesiones de la edición y acompañamiento docente.</p></details><details className="rounded-xl border border-border/60 p-4"><summary className="cursor-pointer font-semibold">¿Puedo cambiar de edición?</summary><p className="mt-2 text-muted-foreground">Antes de pagar puedes volver al catálogo y elegir otra edición disponible.</p></details></div>
          </div>
        </div>

      </section>
      {inquiryHref && (
        <div className="cohort-enrollment-bar fixed inset-x-0 z-40 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-md lg:hidden print:hidden">
          <div className="mx-auto flex max-w-lg items-center gap-2">
            <Button asChild className="h-11 flex-1"><Link href={inquiryHref}>Solicitar información</Link></Button>
            {whatsappHref && (
              <Button asChild variant="outline" className="size-11 bg-card md:hidden">
                <a href={whatsappHref} target="_blank" rel="noreferrer" aria-label="Consultar por WhatsApp"><WhatsAppLogo className="size-5" /></a>
              </Button>
            )}
          </div>
        </div>
      )}
      <BrochureModal open={brochureOpen} onClose={() => setBrochureOpen(false)} cohort={targetCohort} settings={{ whatsappNumber }} />
    </div>
  );
}
