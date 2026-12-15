"use client";

import type { Cohort, Deliverable, User } from "@/types/domain";

import { useState } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen, Calendar, AlertCircle, Users, ClipboardList, ArrowRight, MessageCircle, TrendingDown } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useRemoteData } from "@/lib/use-remote-data";
import { DataSection } from "@/components/dashboard/data-section";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ClassSessionCard } from "@/components/dashboard/class-session-card";
import { AnnouncementsPanel } from "@/components/dashboard/announcements-panel";
import { sessionStatus, upcomingSessions, useSessionClock, type CalendarEvent } from "@/lib/class-sessions";
import { getCohortImageUrl } from "@/lib/media";
import { formatCourseDate } from "@/lib/course-date";

export function TeacherView() {
  const { user } = useAuth();
  const now = useSessionClock();
  const [error, setError] = useState("");
  const [remindingStudent, setRemindingStudent] = useState<string | null>(null);
  const cohortsResource = useRemoteData<Cohort[]>("/academic/cohorts");
  const calendarResource = useRemoteData<CalendarEvent[]>("/academic/calendar-events");
  const attentionResource = useRemoteData<{
    lowProgressStudents: Array<{ studentId: string; studentName: string; email: string; cohortId: string; cohortName: string; courseName: string; progressPercent: number }>;
    pendingForums: Array<{ id: string; title: string; cohortId: string; cohortName: string; lastMessage: string; lastActivityAt: string | null }>;
    pendingDeliverables: Deliverable[];
    totals: { lowProgress: number; pendingForums: number };
  }>("/academic/teacher/attention");
  const data = (cohortsResource.data || []).filter((cohort) => !cohort.teachers?.length || cohort.teachers.some((teacher: User) => teacher.id === user?.id));
  const attention = attentionResource.data || { lowProgressStudents: [], pendingForums: [], totals: { lowProgress: 0, pendingForums: 0 } };
  const pendingDeliverables = (attentionResource.data?.pendingDeliverables || []).slice(0, 8);
  const sessions = (calendarResource.data ?? []).filter(event => event.type === "class");
  const scheduledSessions = upcomingSessions(sessions, now);
  const upcomingEvents = scheduledSessions.slice(0, 4);
  const nextWithoutLink = scheduledSessions.find(session => !session.meetLink);
  if (nextWithoutLink && !upcomingEvents.some(session => session.id === nextWithoutLink.id)) {
    upcomingEvents.push(nextWithoutLink);
  }
  const recentSessions = sessions.filter(session => sessionStatus(session, now) === "ended")
    .sort((first, second) => Date.parse(second.date) - Date.parse(first.date)).slice(0, 3);

  const remindStudent = async (studentId: string, cohortId: string) => {
    const key = `${studentId}-${cohortId}`;
    setRemindingStudent(key);
    try {
      await fetchApi("/academic/teacher/attention/remind", {
        method: "POST",
        body: JSON.stringify({ studentId, cohortId }),
      });
    } catch (err: unknown) {
      setError(getErrorMessage(err, "No se pudo enviar el recordatorio"));
    } finally {
      setRemindingStudent(null);
    }
  };

  const totalStudents = data.reduce((sum, c) => sum + (c.enrollmentCount ?? c.enrolledCount ?? c._count?.enrollments ?? 0), 0);
  const activeCohorts = data.filter(c => c.isActive).length;

  return (
    <div className="space-y-8">
      <PageHeader title="Portal docente" description="Organiza tus clases y revisa las entregas." />

      {error && (
        <div role="alert" className="flex items-center gap-2 p-4 text-[var(--error-text)] bg-red-100 rounded-xl dark:bg-[var(--error-surface)] animate-scale-in">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      <DataSection {...calendarResource} label="próximas clases">
        <section className="space-y-3" aria-labelledby="teacher-next-class">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="teacher-next-class" className="text-xl font-semibold">Próximas clases</h2>
            <Link href="/dashboard/calendar" className="text-sm font-semibold text-primary hover:underline">Ver calendario</Link>
          </div>
          {upcomingEvents.length ? upcomingEvents.map((session) => <ClassSessionCard key={session.id} session={session} now={now} manager teacherWorkflow />) : <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No tienes clases programadas.</p>}
        </section>
        {recentSessions.length > 0 && <section className="mt-5 space-y-3" aria-labelledby="teacher-recent-classes">
          <h2 id="teacher-recent-classes" className="text-xl font-semibold">Clases recientes</h2>
          {recentSessions.map(session => <ClassSessionCard key={session.id} session={session} now={now} manager teacherWorkflow />)}
        </section>}
      </DataSection>
      <DataSection {...attentionResource} label="tareas docentes">
        <section className="space-y-3" aria-labelledby="teacher-queue">
          <h2 id="teacher-queue" className="text-xl font-semibold">Pendientes docentes</h2>
          {pendingDeliverables.length === 0 && attention.pendingForums.length === 0 ? (
            <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No hay entregas ni foros por atender.</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {pendingDeliverables.map((delivery) => (
                <li key={delivery.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
                  <ClipboardList className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold [overflow-wrap:anywhere]">{delivery.evaluationTitle}</p>
                    <p className="text-sm text-muted-foreground">{delivery.courseName} · {delivery.cohortName}</p>
                    {delivery.submittedAt && <p className="text-xs text-muted-foreground">Entregada el {formatCourseDate(delivery.submittedAt)}</p>}
                  </div>
                  {delivery.cohortId && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={delivery.evaluationId ? `/dashboard/aula/${delivery.cohortId}?submission=${delivery.id}#activity-${delivery.evaluationId}` : `/dashboard/classes/${delivery.cohortId}`}>Calificar</Link>
                    </Button>
                  )}
                </li>
              ))}
              {attention.pendingForums.slice(0, 6).map((forum) => (
                <li key={`forum-${forum.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
                  <MessageCircle className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold [overflow-wrap:anywhere]">{forum.title}</p>
                    <p className="text-sm text-muted-foreground">{forum.cohortName} · {forum.lastMessage}</p>
                  </div>
                  <Button asChild size="sm" variant="outline"><Link href={`/dashboard/forums/${forum.id}`}>Abrir foro</Link></Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </DataSection>
      <AnnouncementsPanel />
      <DataSection {...cohortsResource} label="resumen docente">
      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard label="Clases asignadas" value={data.length} detail="Ediciones a tu cargo" icon={BookOpen} />
        <MetricCard label="Estudiantes" value={totalStudents} detail="Matrículas en tus clases" icon={Users} tone="info" />
        <MetricCard label="Ediciones activas" value={activeCohorts} detail="Clases en operación" icon={Calendar} tone="success" />
      </div>

      </DataSection>
      <DataSection {...attentionResource} label="acompañamiento de alumnos">
      <div className="space-y-4">
        <section className="rounded-2xl border border-warning-foreground/25 bg-warning/40 p-5" aria-labelledby="low-progress-title">
          <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-warning-foreground">Acompañamiento</p><h3 id="low-progress-title" className="mt-1 text-lg font-semibold">Estudiantes con bajo progreso</h3></div><span className="rounded-full bg-warning px-2.5 py-1 text-xs font-bold text-warning-foreground">{attention.totals.lowProgress}</span></div>
          {attention.lowProgressStudents.length === 0 ? <p className="text-sm text-muted-foreground">No hay alertas de progreso por atender.</p> : <div className="space-y-2">{attention.lowProgressStudents.slice(0, 6).map((student) => <div key={`${student.studentId}-${student.cohortId}`} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-card p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{student.studentName}</p><p className="truncate text-xs text-muted-foreground">{student.cohortName} · {student.courseName}</p></div><span className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-warning-foreground"><TrendingDown className="h-3.5 w-3.5" />{student.progressPercent}%</span></div>)}</div>}
        </section>
      </div>

      {attention.lowProgressStudents.length > 0 && (
        <section className="rounded-2xl border border-border/60 bg-card p-5" aria-labelledby="teacher-actions-title">
          <div className="mb-4"><p className="text-xs font-semibold uppercase tracking-wider text-primary">Acciones rápidas</p><h3 id="teacher-actions-title" className="mt-1 text-lg font-semibold">Acompaña a tus estudiantes</h3><p className="mt-1 text-sm text-muted-foreground">Envía un recordatorio al campus del estudiante sin salir del dashboard.</p></div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {attention.lowProgressStudents.slice(0, 6).map((student) => {
              const key = `${student.studentId}-${student.cohortId}`;
              return <div key={key} className="flex flex-col gap-3 rounded-xl border border-border/50 bg-background p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="truncate text-sm font-semibold">{student.studentName}</p><p className="truncate text-xs text-muted-foreground">{student.cohortName} · {student.progressPercent}% de avance</p></div><Button type="button" size="sm" variant="outline" onClick={() => void remindStudent(student.studentId, student.cohortId)} disabled={remindingStudent === key} className="shrink-0 text-xs">{remindingStudent === key ? "Enviando…" : "Enviar recordatorio"}</Button></div>;
            })}
          </div>
        </section>
      )}

      </DataSection>
      {/* My Cohorts */}
      <DataSection {...cohortsResource} label="clases asignadas">
      <section>
        <h3 className="text-xl font-semibold tracking-tight mb-4">Mis grupos de clase</h3>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.length === 0 ? (
            <div className="col-span-full py-12 text-center rounded-2xl border border-dashed border-border/50 bg-card/50">
              <BookOpen className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-muted-foreground">No tienes ediciones asignadas actualmente.</p>
            </div>
          ) : (
            data.map((cohort: Cohort) => (
              <Card key={cohort.id} className="group flex flex-col transition-colors duration-150 ease-[var(--ease-out)] hover:border-primary/40">
                <div className="relative h-32 overflow-hidden bg-muted">
                  {getCohortImageUrl(cohort) ? (
                    <Image unoptimized fill sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" src={getCohortImageUrl(cohort)!} alt={`Imagen de ${cohort.name}`} className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]" />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center opacity-30"><BookOpen className="h-14 w-14 text-muted-foreground" aria-hidden="true" /></div>
                  )}
                </div>
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg leading-tight mb-1 group-hover:text-primary transition-colors">
                    {cohort.name}
                  </CardTitle>
                  <CardDescription className="line-clamp-1">
                    {cohort.course?.name || "Desconocido"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="pb-2 flex-1">
                  <div className="text-sm text-muted-foreground space-y-3 mt-2">
                    <div className="flex items-center gap-2 bg-primary/5 p-2.5 rounded-lg">
                      <Users className="h-4 w-4 text-primary" />
                      <span className="font-medium text-foreground">{cohort.enrollmentCount ?? cohort.enrolledCount ?? cohort._count?.enrollments ?? 0} Estudiantes inscritos</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground/70" />
                      <span>Inicia: {new Date(cohort.startDate).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-muted-foreground/70" />
                      <span>Termina: {new Date(cohort.endDate).toLocaleDateString()}</span>
                    </div>
                  </div>
                </CardContent>
                <CardFooter className="pt-4 mt-auto">
                  <Link href={`/dashboard/classes/${cohort.id}`} className="w-full">
                    <Button className="w-full rounded-xl gap-2">
                      Ir al Salón de Clases <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </CardFooter>
              </Card>
            ))
          )}
        </div>
      </section>
      </DataSection>
    </div>
  );
}
