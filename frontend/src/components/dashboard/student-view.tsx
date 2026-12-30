"use client";

import type { Cohort, Enrollment } from "@/types/domain";

import { useAuth } from "@/components/auth-provider";
import { useRemoteData } from "@/lib/use-remote-data";
import { DataSection } from "@/components/dashboard/data-section";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AcademicAreaBadge } from "@/components/ui/academic-accent";
import { Award, BookOpen, CheckCircle2, Library, ArrowRight, TrendingUp, Flame, Trophy, GraduationCap, MonitorPlay, Sparkles, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricCard } from "@/components/dashboard/metric-card";
import { getCohortImageUrl } from "@/lib/media";
import { ClassSessionCard } from "@/components/dashboard/class-session-card";
import { AnnouncementsPanel } from "@/components/dashboard/announcements-panel";
import { CAMPUS_TIME_ZONE, upcomingSessions, useSessionClock, type SessionDetails } from "@/lib/class-sessions";
import { moneyToNumber } from "@/lib/money";

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "Desde cero",
  INTERMEDIATE: "Nivel Intermedio",
  ADVANCED: "Nivel Avanzado",
};

function parseCohortMeta(cohortName?: string, courseName?: string) {
  if (!cohortName) return { code: null, group: "Edición activa", subtitle: "Edición regular" };
  const parts = cohortName.split("|").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const code = parts[0];
    const rest = parts.slice(1).filter((p) => !courseName || p.toLowerCase() !== courseName.toLowerCase());
    const group = rest.join(" · ") || parts[parts.length - 1];
    return { code, group, subtitle: `${code} · ${group}` };
  }
  return { code: null, group: cohortName, subtitle: cohortName };
}

function formatShortDate(value?: string | null) {
  if (!value) return "Por definir";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Por definir";
  return date.toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" });
}

interface LearningOverview {
  nextClass: SessionDetails | null;
  upcomingClasses?: SessionDetails[];
  pendingEvaluations: Array<{ id: string; title: string; dueDate?: string; cohortId: string; courseName: string }>;
  courses: Array<{ cohortId: string; progressPercent: number; completedItems: number; totalItems: number }>;
}

interface Engagement {
  points: number;
  streak: number;
  activeCourses: number;
  badges: Array<{ key: string; label: string; description: string }>;
  nextActivity: { type: string; title: string; cohortId: string } | null;
}

type LearningOverviewWithEngagement = LearningOverview & {
  engagement?: Engagement;
};

export function StudentView() {
  const { user } = useAuth();
  const firstName = user?.firstName?.trim();
  const catalog = useRemoteData<Cohort[]>("/academic/public/cohorts");
  const enrollmentResource = useRemoteData<Enrollment[] | { data: Enrollment[] }>("/academic/enrollments/me");
  const learning = useRemoteData<LearningOverviewWithEngagement>("/academic/student/learning-overview?includeEngagement=true");
  const overview = learning.data;
  const now = useSessionClock();
  const nextClass = upcomingSessions(overview?.upcomingClasses ?? (overview?.nextClass ? [overview.nextClass] : []), now)[0];
  const classDate = new Intl.DateTimeFormat("es-PE", { timeZone: nextClass?.timeZone || CAMPUS_TIME_ZONE });
  const hasClassToday = nextClass && classDate.format(now) === classDate.format(new Date(nextClass.date));
  const engagement = overview?.engagement;
  const nextActivity = engagement?.nextActivity;
  const pendingEvaluation = nextActivity?.type === "evaluation"
    ? overview?.pendingEvaluations.find(item => item.cohortId === nextActivity.cohortId && item.title === nextActivity.title)
    : undefined;
  const nextActivityHref = nextActivity
    ? `/dashboard/my-courses/${nextActivity.cohortId}${nextActivity.type === "evaluation" ? `?seccion=tareas${pendingEvaluation ? `#activity-${pendingEvaluation.id}` : ""}` : "?resume=1"}`
    : null;
  const enrollments = Array.isArray(enrollmentResource.data) ? enrollmentResource.data : enrollmentResource.data?.data || [];
  const enrolledCohorts = enrollments.flatMap((enrollment) => {
    const cohort = enrollment.cohort || catalog.data?.find((item) => item.id === enrollment.cohortId);
    return cohort ? [{ ...cohort, enrollment }] : [];
  });
  const activeCourses = enrolledCohorts.filter(({ enrollment }) => enrollment.status === "ACTIVE");
  const completedCourses = enrolledCohorts.filter(({ enrollment }) => enrollment.status === "COMPLETED");
  const pendingCourses = enrolledCohorts.filter(({ enrollment }) =>
    enrollment.status === "PENDING_PAYMENT"
  );
  const accessibleCourses = [...activeCourses, ...completedCourses];
  const enrolledIds = new Set(enrollments.map((enrollment) => enrollment.cohortId));
  const availableCohorts = (catalog.data || []).filter((cohort) => !enrolledIds.has(cohort.id) && cohort.isActive);
  const router = useRouter();

  const nextCourse = enrolledCohorts
    .map((cohort) => ({
      cohort,
      progress: overview?.courses.find((course) => course.cohortId === cohort.id),
    }))
    .filter((item) => item.cohort.enrollment?.status === "ACTIVE" && item.progress && item.progress.progressPercent < 100)
    .sort((a, b) => (b.progress?.progressPercent || 0) - (a.progress?.progressPercent || 0))[0];

  const greetingEyebrow = firstName
    ? hasClassToday
      ? `¡Hola, ${firstName}! Hoy tienes sesión en vivo`
      : nextClass
        ? `¡Hola, ${firstName}! Tu próxima clase te espera`
        : `¡Hola, ${firstName}! Qué gusto verte por aquí`
    : undefined;

  const campusDescription =
    engagement && engagement.streak > 1
      ? `Llevas ${engagement.streak} días seguidos avanzando. Revisa tus clases y próximas entregas.`
      : "Consulta tus clases en vivo, materiales y próximas entregas.";

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={greetingEyebrow}
        title="Tu campus de aprendizaje"
        description={campusDescription}
      />

      <DataSection {...learning} label="tus clases">
      {nextClass && <section aria-labelledby="student-next-class" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="student-next-class" className="text-xl font-semibold">{hasClassToday ? "Clase de hoy" : "Próxima clase"}</h2>
          <Link href="/dashboard/calendar" className="text-sm font-semibold text-primary hover:underline">Ver calendario</Link>
        </div>
        <ClassSessionCard session={nextClass} now={now} />
      </section>}
      {Boolean(overview?.pendingEvaluations.length) && <section aria-labelledby="student-assignments" className="space-y-3">
        <h2 id="student-assignments" className="text-xl font-semibold">Evaluaciones pendientes</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {overview?.pendingEvaluations.slice(0, 3).map(evaluation => (
            <li key={evaluation.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{evaluation.title}</p>
                <p className="text-sm text-muted-foreground">{evaluation.courseName} · {evaluation.dueDate ? new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: CAMPUS_TIME_ZONE }).format(new Date(evaluation.dueDate)) : "Sin fecha límite"}</p>
              </div>
              <Button asChild size="sm" variant="outline"><Link aria-label={`Abrir actividad ${evaluation.title}`} href={`/dashboard/my-courses/${evaluation.cohortId}?seccion=tareas#activity-${evaluation.id}`}>Abrir actividad</Link></Button>
            </li>
          ))}
        </ul>
      </section>}
      {nextCourse && (
        <Card className="overflow-hidden">
          <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">Continúa con {nextCourse.cohort.course?.name || nextCourse.cohort.name}</h2>
              <p className="mt-2 text-sm text-muted-foreground">Retoma tu aprendizaje en {nextCourse.cohort.name} y mantén tu avance.</p>
              <div className="mt-5 max-w-xl">
                <div className="mb-1.5 flex justify-between text-xs font-medium"><span>Progreso del curso</span><span className="tabular-nums">{nextCourse.progress?.progressPercent || 0}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-primary/15"><div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-[var(--ease-out)]" style={{ width: `${nextCourse.progress?.progressPercent || 0}%` }} /></div>
              </div>
            </div>
            <Button asChild className="w-full gap-2 sm:w-auto"><Link href={`/dashboard/my-courses/${nextCourse.cohort.id}?resume=1`}>Continuar curso <ArrowRight className="h-4 w-4" /></Link></Button>
          </div>
        </Card>
      )}
      {(!nextClass || !overview?.pendingEvaluations.length) && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted-foreground">
        <p>{[!nextClass && "No tienes clases programadas.", !overview?.pendingEvaluations.length && "No tienes entregas pendientes."].filter(Boolean).join(" ")}</p>
        {!nextClass && <Link href="/dashboard/calendar" className="font-semibold text-primary hover:underline">Ver calendario</Link>}
      </div>}
      </DataSection>
      <AnnouncementsPanel />
      <DataSection {...learning} label="tu progreso y actividades">


      {engagement && (
        <section className="grid gap-4 lg:grid-cols-[1.15fr_1fr]" aria-labelledby="engagement-title">
          <Card className="border-border">
            <CardHeader className="pb-3">
              <CardDescription className="font-semibold text-muted-foreground">Tu ritmo semanal</CardDescription>
              <CardTitle id="engagement-title" className="flex items-center gap-2 font-display">
                <Trophy className="h-5 w-5 text-[var(--hero-accent)]" />
                <span className="tabular-nums">{engagement.points}</span> puntos de aprendizaje
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border/60 bg-background p-3.5">
                  <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Flame className="h-4 w-4 text-[var(--enrollment)]" /> Racha actual
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {engagement.streak}{" "}
                    <span className="text-sm font-medium text-muted-foreground">
                      {engagement.streak === 1 ? "día" : "días"}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-border/60 bg-background p-3.5">
                  <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Award className="h-4 w-4 text-primary" /> Logros obtenidos
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{engagement.badges.length}</p>
                </div>
              </div>
              {engagement.badges.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {engagement.badges.slice(0, 4).map((badge) => (
                    <span
                      key={badge.key}
                      title={badge.description}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hero-accent)]/35 bg-[var(--hero-accent)]/12 px-2.5 py-1 text-xs font-semibold text-foreground"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--enrollment)] dark:text-[var(--hero-accent)]" aria-hidden="true" />
                      {badge.label}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs leading-5 text-muted-foreground">
                  Completa tu siguiente actividad o sesión en vivo para desbloquear tu primer logro.
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3"><CardTitle className="font-display text-lg">Siguiente actividad</CardTitle></CardHeader>
            <CardContent>
              {nextActivity && nextActivityHref ? (
                <Link href={nextActivityHref} className="group flex items-center justify-between rounded-xl border border-primary/25 bg-primary/5 p-4 transition-colors hover:border-primary/60 hover:bg-primary/10">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                      {nextActivity.type === "evaluation" ? "Evaluación pendiente" : "Retoma tu avance"}
                    </p>
                    <p className="mt-1 font-semibold text-foreground">{nextActivity.title}</p>
                  </div>
                  <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                </Link>
              ) : (
                <p className="text-sm leading-6 text-muted-foreground">
                  Vas al día con tu programa. Cuando tu docente publique una nueva actividad, aparecerá aquí.
                </p>
              )}
            </CardContent>
          </Card>
        </section>
      )}

      </DataSection>

      <DataSection {...enrollmentResource} label="tus cursos">
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        <MetricCard label="Cursos activos" value={activeCourses.length} detail="Matrículas vigentes" icon={Library} />
        <MetricCard label="Completados" value={completedCourses.length} detail="Cursos finalizados" icon={CheckCircle2} tone="success" />
        <MetricCard label="Disponibles" value={catalog.error || catalog.loading ? "—" : availableCohorts.length} detail="Programas listos para ti" icon={TrendingUp} tone="warning" />
      </div>

      {pendingCourses.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="student-pending-enrollments">
          <h2 id="student-pending-enrollments" className="text-lg font-semibold">Matrículas pendientes</h2>
          <ul className="mt-2 divide-y divide-border">
            {pendingCourses.map((cohort) => (
              <li key={cohort.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">{cohort.course?.name || cohort.name}</p>
                  {cohort.course?.name && <p className="text-sm text-muted-foreground">{cohort.name}</p>}
                  <p className="text-sm text-muted-foreground">Pago pendiente</p>
                </div>
                <Button asChild variant="outline" size="sm"><Link href="/dashboard/my-payments">Ver estado del pago</Link></Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {accessibleCourses.length > 0 && (
        <section>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h3 className="text-xl font-bold tracking-tight flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Library className="h-4 w-4" />
              </span>
              Mis cursos
            </h3>
            <Link href="/dashboard/my-courses" className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1">
              Ver todos mis cursos <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {accessibleCourses.map((cohort) => {
              const courseProgress = overview?.courses.find((course) => course.cohortId === cohort.id);
              const status = cohort.enrollment?.status;
              const statusLabel = status === "COMPLETED" ? "Completado" : "En curso";
              const meta = parseCohortMeta(cohort.name, cohort.course?.name);
              const levelText = (cohort.course?.level && LEVEL_LABELS[cohort.course.level]) || "Programa Oficial";
              const progressPct = courseProgress?.progressPercent ?? 0;

              return (
                <article
                  key={cohort.id}
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-[var(--shadow-raised)] transition-colors duration-150 ease-[var(--ease-out)] hover:border-primary/40"
                >
                  {/* Cinematic Cover Image */}
                  <div className="relative h-44 overflow-hidden bg-muted">
                    {getCohortImageUrl(cohort) ? (
                      <Image
                        unoptimized
                        fill
                        sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
                        src={getCohortImageUrl(cohort)!}
                        alt={`Imagen de ${cohort.course?.name || cohort.name}`}
                        className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center opacity-30">
                        <Library className="h-14 w-14 text-muted-foreground" aria-hidden="true" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" />
                    <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/15" />

                    {/* Top Floating Badges */}
                    <div className="absolute left-3.5 right-3.5 top-3.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-brand-ink/80 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white backdrop-blur-md">
                        <GraduationCap className="h-3.5 w-3.5 text-[var(--hero-accent)]" />
                        {levelText}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur-md ${
                          status === "COMPLETED"
                            ? "border border-[var(--info-foreground)]/30 bg-[var(--info)] text-[var(--info-foreground)]"
                            : "border border-[var(--success-foreground)]/30 bg-[var(--success)] text-[var(--success-foreground)]"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    {/* Bottom Cover Cohort Label */}
                    <div className="absolute bottom-3 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span title={`${meta.code ? `${meta.code} · ` : ""}${meta.group}`} className="inline-block truncate rounded-md bg-[var(--hero-surface)]/80 px-2 py-0.5 text-[11px] font-medium text-[var(--on-hero)] backdrop-blur-md">
                          {meta.code ? `${meta.code} · ` : ""}{meta.group}
                        </span>
                      </div>
                      {cohort.modality && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--on-hero)]/85">
                          <MonitorPlay className="h-3 w-3" />
                          {cohort.modality === "ONLINE" ? "En vivo" : cohort.modality}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col p-5">
                    <AcademicAreaBadge courseName={cohort.course?.name || cohort.courseName || cohort.name} className="mb-2" />
                    <h4 title={cohort.course?.name || cohort.name} className="text-lg font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-primary line-clamp-1">
                      {cohort.course?.name || cohort.name}
                    </h4>
                    <p title={cohort.name} className="mt-1 truncate text-xs text-muted-foreground">
                      {cohort.name}
                    </p>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/50 pt-3.5 text-xs">
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">Inicio</p>
                        <p title={formatShortDate(cohort.startDate)} className="mt-0.5 truncate font-semibold tabular-nums text-foreground">{formatShortDate(cohort.startDate)}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">Finalización</p>
                        <p title={cohort.endDate ? formatShortDate(cohort.endDate) : "En curso"} className="mt-0.5 truncate font-semibold tabular-nums text-foreground">
                          {cohort.endDate ? formatShortDate(cohort.endDate) : "En curso"}
                        </p>
                      </div>
                    </div>

                    {/* Progress Block */}
                    {courseProgress && (
                      <div className="mt-4 space-y-2 border-t border-border/50 pt-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-muted-foreground">Progreso</span>
                          <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-foreground">
                            {courseProgress.totalItems > 0 && (
                              <span className="text-[11px] font-normal text-muted-foreground">
                                {courseProgress.completedItems}/{courseProgress.totalItems}
                              </span>
                            )}
                            <span className="text-primary">{progressPct}%</span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-300 ease-[var(--ease-out)]"
                            style={{ width: `${Math.max(progressPct, 4)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Action Footer */}
                    <div className="mt-auto pt-4 flex items-center gap-2">
                      <Button asChild className="flex-1 gap-2 rounded-xl font-semibold">
                        <Link href={`/dashboard/my-courses/${cohort.id}`}>Entrar al aula virtual <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      </DataSection>

      {/* Available Cohorts */}
      <DataSection {...catalog} label="programas disponibles">
      <section>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h3 className="text-xl font-bold tracking-tight flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <BookOpen className="h-4 w-4" />
            </span>
            Ediciones Disponibles para Matricularte
          </h3>
          <Link href="/dashboard/catalog" className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1">
            Explorar catálogo completo <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {availableCohorts.length === 0 ? (
            <div className="col-span-full py-12 text-center rounded-2xl border border-dashed border-border/50 bg-card/50">
              <BookOpen className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-muted-foreground">No hay ediciones nuevas disponibles en este momento.</p>
            </div>
          ) : (
            availableCohorts.map((cohort: Cohort) => {
              const isFull = cohort.enrolledCount >= cohort.maxCapacity;
              const pctFull = Math.min((cohort.enrolledCount / Math.max(cohort.maxCapacity, 1)) * 100, 100);
              const seatsLeft = Math.max(cohort.maxCapacity - cohort.enrolledCount, 0);
              const meta = parseCohortMeta(cohort.name, cohort.course?.name);
              const levelText = (cohort.course?.level && LEVEL_LABELS[cohort.course.level]) || "Programa Oficial";
              const priceAmount = moneyToNumber(cohort.price);

              return (
                <article
                  key={cohort.id}
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card shadow-[var(--shadow-raised)] transition-colors duration-150 ease-[var(--ease-out)] hover:border-primary/40"
                >
                  {/* Cover Image */}
                  <div className="relative h-44 overflow-hidden bg-muted">
                    {getCohortImageUrl(cohort) ? (
                      <Image
                        unoptimized
                        fill
                        sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
                        src={getCohortImageUrl(cohort)!}
                        alt={`Imagen de ${cohort.course?.name || cohort.name}`}
                        className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center opacity-30">
                        <BookOpen className="h-14 w-14 text-muted-foreground" aria-hidden="true" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" />
                    <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/15" />

                    {/* Top Badges */}
                    <div className="absolute left-3.5 right-3.5 top-3.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-brand-ink/80 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                        <MonitorPlay className="h-3 w-3 text-[var(--hero-accent)]" />
                        {levelText}
                      </span>
                      <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-extrabold text-[#0C1424] shadow-sm">
                        {priceAmount > 0 ? `S/ ${priceAmount.toFixed(2)}` : "Gratis"}
                      </span>
                    </div>

                    {/* Bottom Cover Label */}
                    <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <span title={`${meta.code ? `${meta.code} · ` : ""}${meta.group}`} className="truncate rounded-md bg-[var(--hero-surface)]/80 px-2 py-0.5 text-[11px] font-medium text-[var(--on-hero)] backdrop-blur-md">
                        {meta.code ? `${meta.code} · ` : ""}{meta.group}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-[var(--hero-accent)]">
                        <Users className="h-3 w-3" />
                        {isFull ? "Agotado" : `${seatsLeft} libres`}
                      </span>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col p-5">
                    <h4 title={cohort.course?.name || cohort.name} className="text-lg font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-primary line-clamp-1">
                      {cohort.course?.name || cohort.name}
                    </h4>
                    <p title={cohort.name} className="mt-1 truncate text-xs text-muted-foreground">
                      {cohort.name}
                    </p>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/50 pt-3.5 text-xs">
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">Inicio</p>
                        <p title={formatShortDate(cohort.startDate)} className="mt-0.5 truncate font-semibold tabular-nums text-foreground">{formatShortDate(cohort.startDate)}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">Modalidad</p>
                        <p title={cohort.modality === "ONLINE" ? "Clases en vivo" : cohort.modality || "En línea"} className="mt-0.5 truncate font-semibold text-foreground">
                          {cohort.modality === "ONLINE" ? "Clases en vivo" : cohort.modality || "En línea"}
                        </p>
                      </div>
                    </div>

                    {/* Occupancy Bar */}
                    <div className="mt-4 border-t border-border/50 pt-3.5">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-medium tabular-nums text-muted-foreground">
                          {cohort.enrolledCount} / {cohort.maxCapacity} vacantes ocupadas
                        </span>
                        <span className="font-bold tabular-nums text-foreground">{Math.round(pctFull)}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out)] ${
                            pctFull >= 90 ? "bg-[var(--error-text)]" : pctFull >= 60 ? "bg-[var(--warning-foreground)]" : "bg-[var(--success-foreground)]"
                          }`}
                          style={{ width: `${Math.max(pctFull, 6)}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-auto pt-4">
                      <Button
                        className="w-full cursor-pointer rounded-xl font-semibold gap-2"
                        onClick={() => router.push(`/cohorts/${cohort.id}`)}
                        variant="default"
                        disabled={isFull}
                      >
                        {isFull ? "Sin Cupos" : "Ver Detalles del Curso"}
                        {!isFull && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
      </DataSection>
    </div>
  );
}
