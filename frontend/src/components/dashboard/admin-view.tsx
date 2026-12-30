"use client";

import { useState, useEffect } from "react";
import { fetchApi } from "@/lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, BookOpen, Calendar, AlertCircle, CheckCircle2, PlusCircle, Users, BarChart3, TrendingUp, Download, ContactRound, ArrowRight, Eye } from "lucide-react";
import { CreateUserModal } from "@/components/admin/create-user-modal";
import { CreateCourseModal } from "@/components/admin/create-course-modal";
import { CreateCohortModal } from "@/components/admin/create-cohort-modal";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { exportToExcel } from "@/lib/export-utils";
import type { Money } from "@/lib/money";
import { formatMoney, moneyToNumber } from "@/lib/money";
import { useRemoteData } from "@/lib/use-remote-data";
import { DataSection } from "@/components/dashboard/data-section";
import type { Cohort, Payment } from "@/types/domain";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricCard } from "@/components/dashboard/metric-card";
import { IconBadge } from "@/components/ui/academy-icons";
import Link from "next/link";
import { WorkspaceTabs } from "@/components/dashboard/workspace-tabs";
import { sessionManagerHref, upcomingSessions, useSessionClock, type CalendarEvent } from "@/lib/class-sessions";
import type { EnrollmentPage } from "@/components/enrollments/model";

interface DashboardMetrics {
  totalRevenue: Money;
  totalStudents: number;
  activeCohorts: number;
  revenueByMonth: Array<{ month: string; revenue: Money }>;
}

interface OperationalData {
  pendingProspects: number;
  overdueProspects: number;
  pendingPayments: number;
  upcomingCohorts: Array<{ id: string; name: string; startDate: string; course?: { name?: string } }>;
  lowOccupancy: Array<{ id: string; name: string; occupancy: number; course?: { name?: string } }>;
  fullCohorts: Array<{ id: string; name: string; course?: { name?: string } }>;
}

interface DataQualityData { score: number; counts: { courses: number; cohorts: number; users: number; payments: number } }

interface ConversionOverview {
  days: number;
  funnel: Array<{ event: string; count: number }>;
  whatsappClicks: number;
}

export function AdminView() {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");


  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [isCohortModalOpen, setIsCohortModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const metricsResource = useRemoteData<DashboardMetrics>("/academic/metrics");
  const prospectsResource = useRemoteData<{ byStatus: Record<string, number>; overdue: number }>("/prospects/stats");
  const paymentsResource = useRemoteData<{ data: Payment[]; pagination: { total: number } }>("/payments/pending?page=1&limit=1");
  const enrollmentsResource = useRemoteData<EnrollmentPage>("/academic/enrollment-management?status=PENDING_PAYMENT&limit=1");
  const calendarResource = useRemoteData<CalendarEvent[]>("/academic/calendar-events");
  const now = useSessionClock();
  const sessionsMissingLink = upcomingSessions((calendarResource.data ?? []).filter(event => event.type === "class" && !event.meetLink), now);
  const firstPendingPayment = paymentsResource.data?.data?.[0];
  const firstPendingEnrollment = enrollmentsResource.data?.data?.[0];
  const cohortsResource = useRemoteData<Cohort[]>("/academic/cohorts");
  const qualityResource = useRemoteData<DataQualityData>("/academic/data-quality");
  const conversionResource = useRemoteData<ConversionOverview>("/analytics/conversion?days=30");
  const metrics = metricsResource.data;
  const quality = qualityResource.data;
  const webVisits30d = conversionResource.data?.funnel?.find((item) => item.event === "LANDING_VIEW")?.count ?? 0;
  const programViews30d = conversionResource.data?.funnel?.find((item) => item.event === "PROGRAM_VIEW")?.count ?? 0;
  const byStatus = prospectsResource.data?.byStatus || {};
  const operationalCohorts = (cohortsResource.data || []).filter((cohort) => cohort.isActive && new Date(cohort.endDate) >= new Date());
  const operations: OperationalData = {
    pendingProspects: (byStatus.NEW || 0) + (byStatus.CONTACTED || 0) + (byStatus.INTERESTED || 0),
    overdueProspects: prospectsResource.data?.overdue || 0,
    pendingPayments: paymentsResource.data?.pagination?.total || 0,
    upcomingCohorts: operationalCohorts.filter((cohort) => new Date(cohort.startDate) >= new Date()).sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()).slice(0, 4),
    lowOccupancy: operationalCohorts.map((cohort) => ({ ...cohort, occupancy: cohort.maxStudents ? Math.round(((cohort.enrollmentCount || 0) / cohort.maxStudents) * 100) : 0 })).filter((cohort) => cohort.occupancy < 35).sort((a, b) => a.occupancy - b.occupancy),
    fullCohorts: operationalCohorts.filter((cohort) => (cohort.enrollmentCount || 0) >= cohort.maxStudents),
  };
  const loadData = () => { void metricsResource.reload(); void prospectsResource.reload(); void paymentsResource.reload(); void cohortsResource.reload(); void qualityResource.reload(); void enrollmentsResource.reload(); void calendarResource.reload(); void conversionResource.reload(); };
  const operationsState = {
    loading: prospectsResource.loading || paymentsResource.loading || cohortsResource.loading,
    error: [prospectsResource.error, paymentsResource.error, cohortsResource.error].filter(Boolean).join(" "),
    reload: () => { void prospectsResource.reload(); void paymentsResource.reload(); void cohortsResource.reload(); },
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const studentsData = await fetchApi("/academic/export-students");
      if (!studentsData || studentsData.length === 0) {
        setError("No hay datos para exportar");
        setIsExporting(false);
        return;
      }

      await exportToExcel(studentsData, "estudiantes_" + new Date().toISOString().slice(0, 10), "Estudiantes");
      setSuccess("Reporte descargado correctamente");
    } catch  {
      setError("Error al exportar datos");
    } finally {
      setIsExporting(false);
    }
  };

  // Auto-dismiss success messages
  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(""), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  const statCards = [
    { label: "Ingresos totales", value: `S/ ${formatMoney(metrics?.totalRevenue)}`, icon: TrendingUp, tone: "success" as const, detail: "Matrículas completadas" },
    { label: "Alumnos matriculados", value: metrics?.totalStudents || 0, icon: Users, tone: "info" as const, detail: "Estudiantes activos" },
    { label: "Ediciones activas", value: metrics?.activeCohorts || 0, icon: Calendar, tone: "primary" as const, detail: "Clases en operación" },
    { label: "Visitas web (30 días)", value: webVisits30d, icon: Eye, tone: "warning" as const, detail: `${programViews30d} vistas a programas` },
  ];
  const recentRevenue = metrics?.revenueByMonth || [];
  const lastRevenue = recentRevenue.at(-1);
  const previousRevenue = recentRevenue.at(-2);
  const monthlyChange = lastRevenue && previousRevenue && moneyToNumber(previousRevenue.revenue) > 0 ? Math.round((moneyToNumber(lastRevenue.revenue) / moneyToNumber(previousRevenue.revenue) - 1) * 100) : null;

  const quickActions = [
    {
      label: "Crear Curso",
      description: "Añadir nuevo curso al catálogo",
      icon: BookOpen,
      tone: "primary" as const,
      onClick: () => setIsCourseModalOpen(true),
    },
    {
      label: "Registrar Usuario",
      description: "Añadir nuevo usuario al sistema",
      icon: Users,
      tone: "info" as const,
      onClick: () => setIsUserModalOpen(true),
    },
    {
      label: "Abrir Edición",
      description: "Programar nueva clase de un curso",
      icon: Calendar,
      tone: "gold" as const,
      onClick: () => setIsCohortModalOpen(true),
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        title="Panel de administración"
        description={new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      />

      {error && (
        <div role="alert" className="flex items-center gap-2 p-4 text-[var(--error-text)] bg-[var(--error-surface)] border border-[var(--error-text)]/20 rounded-xl animate-[var(--animate-scale-in)]">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 p-4 text-[var(--success-foreground)] bg-[var(--success)] border border-[var(--success-foreground)]/20 rounded-xl animate-[var(--animate-scale-in)]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <p>{success}</p>
        </div>
      )}

      <section aria-labelledby="admin-today" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="admin-today" className="text-xl font-semibold">Requiere atención</h2>
          <Button asChild variant="outline" size="sm"><Link href="/dashboard/admissions">Bandeja de Admisión</Link></Button>
        </div>
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:gap-3 xl:grid-cols-4">
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Prospectos por contactar</h3>
            <p className="text-sm text-muted-foreground tabular-nums">
              {prospectsResource.error ? "No se pudieron consultar" : prospectsResource.data ? `${byStatus.NEW || 0} sin contactar` : "Consultando…"}
            </p>
            {operations.overdueProspects > 0 && <p className="text-sm text-[var(--warning-foreground)]">{operations.overdueProspects} seguimientos vencidos</p>}
            <Link className="inline-block text-sm font-semibold text-primary hover:underline" href="/dashboard/prospects">Abrir prospectos</Link>
          </div>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">{paymentsResource.error ? "Pagos" : "Pagos por validar"}</h3>
            <p className="text-sm text-muted-foreground tabular-nums">{paymentsResource.error ? "No se pudieron consultar" : paymentsResource.data ? `${operations.pendingPayments} pendientes` : "Consultando…"}</p>
            <Link className="text-sm font-semibold text-primary hover:underline" href={firstPendingPayment ? `/dashboard/payments?search=${firstPendingPayment.id}` : "/dashboard/payments"}>{firstPendingPayment ? "Revisar primer pago" : "Ver pagos"}</Link>
          </div>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Matrículas pendientes de pago</h3>
            <p className="text-sm text-muted-foreground tabular-nums">{enrollmentsResource.loading ? "Consultando…" : enrollmentsResource.data?.pagination ? `${enrollmentsResource.data.pagination.total} pendientes` : "No se pudieron consultar"}</p>
            <Link className="text-sm font-semibold text-primary hover:underline" href={firstPendingEnrollment ? `/dashboard/rrhh/enrollments?${new URLSearchParams({ status: "PENDING_PAYMENT", enrollment: firstPendingEnrollment.id, search: firstPendingEnrollment.user.email })}` : "/dashboard/rrhh/enrollments?status=PENDING_PAYMENT"}>{firstPendingEnrollment ? "Revisar primera matrícula" : "Ver matrículas"}</Link>
          </div>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Sesiones sin enlace</h3>
            <p className="text-sm text-muted-foreground tabular-nums">{calendarResource.error ? "No se pudieron consultar" : calendarResource.data ? `${sessionsMissingLink.length} próximas sesiones` : "Consultando…"}</p>
            <ul className="space-y-1 text-sm">{sessionsMissingLink.slice(0, 3).map(session => <li key={session.id}><Link title={session.title} className="block truncate font-semibold text-primary hover:underline" href={sessionManagerHref(session) ?? "/dashboard/calendar"}>{session.title}</Link></li>)}</ul>
            <Link className="text-sm font-semibold text-primary hover:underline" href="/dashboard/calendar">Ver calendario</Link>
          </div>
        </div>
      </section>
      <section aria-labelledby="admin-metrics" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="admin-metrics" className="text-xl font-semibold">Indicadores</h2>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link href="/dashboard/reports">Ver tráfico y reportes</Link></Button>
            <Button variant="outline" size="sm" onClick={loadData}>Actualizar indicadores</Button>
            <Button onClick={handleExportExcel} disabled={isExporting} variant="outline" size="sm" className="gap-2">
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Exportar estudiantes
            </Button>
          </div>
        </div>
        <DataSection {...metricsResource} label="indicadores administrativos">
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:gap-3 xl:grid-cols-4">
            {statCards.map((stat) => <MetricCard key={stat.label} {...stat} compact />)}
          </div>
        </DataSection>
      </section>
      <WorkspaceTabs label="Áreas del resumen administrativo" tabs={[{ id: "operations", label: "Prioridades de hoy", content: <DataSection {...operationsState} label="prioridades operativas">
      <section className="grid gap-4 lg:grid-cols-[1fr_1.6fr]" aria-label="Prioridades operativas">
        <Card className="border-[var(--warning-foreground)]/25 bg-[var(--warning)]/60">
          <CardHeader className="pb-3"><CardDescription className="flex items-center gap-2 font-semibold uppercase tracking-wider text-[var(--warning-foreground)]"><ContactRound className="h-4 w-4 shrink-0" /> Seguimiento comercial</CardDescription><CardTitle className="text-3xl tabular-nums">{operations.pendingProspects}</CardTitle><CardDescription className="text-[var(--warning-foreground)]/85">{operations.overdueProspects ? `${operations.overdueProspects} requieren atención hoy` : "Prospectos en proceso"}</CardDescription></CardHeader>
          <CardContent><Link href="/dashboard/prospects" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">Revisar prospectos <ArrowRight className="h-4 w-4" /></Link></CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardDescription className="flex items-center gap-2 font-semibold uppercase tracking-wider"><Calendar className="h-4 w-4 text-primary" /> Próximas ediciones</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {operations.upcomingCohorts.length ? operations.upcomingCohorts.map((cohort) => <Link key={cohort.id} href={`/dashboard/cohorts`} className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2 text-sm hover:border-primary/40"><span className="min-w-0 truncate"><span title={cohort.course?.name || cohort.name} className="block font-medium truncate">{cohort.course?.name || cohort.name}</span><span className="text-xs text-muted-foreground">{cohort.name}</span></span><span className="ml-3 shrink-0 text-xs font-semibold text-primary">{new Date(cohort.startDate).toLocaleDateString("es-PE", { day: "2-digit", month: "short" })}</span></Link>) : <p className="text-sm text-muted-foreground">No hay ediciones próximas registradas.</p>}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 md:grid-cols-2" aria-label="Salud de ediciones">
        <Card className="border-[var(--warning-foreground)]/25 bg-[var(--warning)]/60">
          <CardHeader className="pb-3"><CardDescription className="flex items-center gap-2 font-semibold uppercase tracking-wider text-[var(--warning-foreground)]"><Users className="h-4 w-4 shrink-0" /> Baja ocupación</CardDescription><CardTitle className="text-2xl tabular-nums">{operations.lowOccupancy.length} ediciones</CardTitle><CardDescription className="text-[var(--warning-foreground)]/85">Menos de 35% de cupos ocupados</CardDescription></CardHeader>
          <CardContent className="space-y-2">{operations.lowOccupancy.length ? operations.lowOccupancy.slice(0, 4).map((cohort) => <Link key={cohort.id} href="/dashboard/cohorts" className="flex items-center justify-between rounded-lg border border-border/50 bg-card/70 px-3 py-2 text-sm"><span title={cohort.course?.name || cohort.name} className="truncate">{cohort.course?.name || cohort.name}</span><span className="ml-3 shrink-0 font-semibold tabular-nums text-[var(--warning-foreground)]">{cohort.occupancy}%</span></Link>) : <p className="text-sm text-[var(--warning-foreground)]/85">No hay alertas de baja ocupación.</p>}</CardContent>
        </Card>
        <Card className="border-[var(--success-foreground)]/25 bg-[var(--success)]/60">
          <CardHeader className="pb-3"><CardDescription className="flex items-center gap-2 font-semibold uppercase tracking-wider text-[var(--success-foreground)]"><CheckCircle2 className="h-4 w-4 shrink-0" /> Ediciones llenas</CardDescription><CardTitle className="text-2xl tabular-nums">{operations.fullCohorts.length}</CardTitle><CardDescription className="text-[var(--success-foreground)]/85">Requieren cerrar inscripciones o abrir otra edición</CardDescription></CardHeader>
          <CardContent className="space-y-2">{operations.fullCohorts.length ? operations.fullCohorts.slice(0, 4).map((cohort) => <Link key={cohort.id} href="/dashboard/cohorts" title={cohort.course?.name || cohort.name} className="block truncate rounded-lg border border-border/50 bg-card/70 px-3 py-2 text-sm">{cohort.course?.name || cohort.name}</Link>) : <p className="text-sm text-[var(--success-foreground)]/85">No hay ediciones llenas.</p>}</CardContent>
        </Card>
      </section>

      </DataSection> }, { id: "quality", label: "Calidad de datos", content: <DataSection {...qualityResource} label="calidad de datos">
      {quality && <section aria-label="Calidad de datos" className="rounded-xl border border-border/50 bg-card p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-bold">Calidad de datos</h2><p className="text-sm text-muted-foreground">Detecta cursos, ediciones, usuarios y pagos incompletos antes de publicar o cobrar.</p></div><div className={`shrink-0 rounded-full px-4 py-2 text-lg font-bold tabular-nums ${quality.score >= 90 ? "bg-[var(--success)] text-[var(--success-foreground)]" : quality.score >= 70 ? "bg-[var(--warning)] text-[var(--warning-foreground)]" : "bg-[var(--error-surface)] text-[var(--error-text)]"}`}>{quality.score}/100</div></div><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{Object.entries(quality.counts).map(([key, value]) => <div key={key} className="rounded-lg bg-muted/40 p-3"><p className="text-xs capitalize text-muted-foreground">{({ courses: "Cursos", cohorts: "Ediciones", users: "Usuarios", payments: "Pagos" } as Record<string, string>)[key] || key} con alertas</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p></div>)}</div></section>}

      </DataSection> }, { id: "revenue", label: "Evolución de ingresos", content: <>
      {monthlyChange !== null && <p className="workspace-note"><strong className="tabular-nums text-foreground">{monthlyChange > 0 ? "+" : ""}{monthlyChange}%</strong> en {lastRevenue?.month} frente a {previousRevenue?.month}. La comparación utiliza los meses disponibles y puede incluir el mes en curso.</p>}
      {/* Gráfico de Ingresos */}
      {!metricsResource.loading && !metricsResource.error && <Card className="dashboard-panel overflow-hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><BarChart3 className="w-5 h-5 text-primary" /> Ingresos de los últimos 6 meses</CardTitle>
          <CardDescription>Rendimiento de ventas por matrículas completadas</CardDescription>
        </CardHeader>
        <CardContent className="h-[300px] w-full">
          {metrics?.revenueByMonth && metrics.revenueByMonth.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metrics.revenueByMonth.map((item) => ({ ...item, revenue: moneyToNumber(item.revenue) }))} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fill: 'var(--muted-foreground)', fontSize: 12}} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{fill: 'var(--muted-foreground)', fontSize: 12}} tickFormatter={(value) => `S/ ${value}`} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '12px', border: '1px solid var(--border)', boxShadow: 'var(--shadow-raised)' }}
                  formatter={(value) => [`S/ ${Number(value || 0).toFixed(2)}`, 'Ingresos']}
                />
                <Line type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6, stroke: 'var(--primary)', strokeWidth: 2, fill: 'var(--card)' }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              No hay datos de ingresos suficientes
            </div>
          )}
        </CardContent>
      </Card>

      }
      </> }]} />
      {/* Quick Actions */}
      <div>
        <h2 className="mb-4 flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-primary" />
          Acciones Rápidas
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {quickActions.map((action) => (
              <button
                key={action.label}
                onClick={action.onClick}
                className="text-left rounded-2xl border border-border/60 bg-card p-6 transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] hover:border-primary/40 active:scale-[0.99] group"
              >
                <div className="flex items-center gap-4">
                  <IconBadge icon={action.icon} tone={action.tone} size="lg" className="group-hover:scale-105" />
                  <div>
                    <p className="font-semibold group-hover:text-primary transition-colors">{action.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{action.description}</p>
                  </div>
                </div>
                <div className="mt-4 text-primary text-sm font-medium opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100 transition-opacity duration-150 flex items-center gap-1">
                  <PlusCircle className="h-3.5 w-3.5" /> Crear ahora
                </div>
              </button>
          ))}
        </div>
      </div>

      <CreateUserModal
        isOpen={isUserModalOpen}
        onClose={() => setIsUserModalOpen(false)}
        onSuccess={() => { setSuccess("Usuario creado exitosamente"); loadData(); }}
      />
      <CreateCourseModal
        isOpen={isCourseModalOpen}
        onClose={() => setIsCourseModalOpen(false)}
        onSuccess={() => { setSuccess("Curso creado exitosamente"); loadData(); }}
      />
      <CreateCohortModal
        isOpen={isCohortModalOpen}
        onClose={() => setIsCohortModalOpen(false)}
        onSuccess={() => { setSuccess("Edición creada exitosamente"); loadData(); }}
      />
    </div>
  );
}
