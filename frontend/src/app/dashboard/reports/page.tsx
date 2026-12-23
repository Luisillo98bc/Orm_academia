"use client";

import { downloadReport } from "@/lib/export-utils";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { FormEvent } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { useRemoteData } from "@/lib/use-remote-data";
import { DataSection } from "@/components/dashboard/data-section";
import { useConfirm } from "@/components/confirm-provider";
import { Button } from "@/components/ui/button";
import { formatCourseDate } from "@/lib/course-date";
import { TrendingUp, Users, BookOpen, Calendar, DollarSign, Activity, Download, Star, CheckCircle2, Trash2 } from "lucide-react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { Cohort } from "@/types/domain";
import type { Money } from "@/lib/money";
import { formatMoney, moneyToNumber } from "@/lib/money";
import { campusDateInputValue } from "@/lib/course-date";
import { WorkspaceTabs } from "@/components/dashboard/workspace-tabs";
import { PageHeader } from "@/components/dashboard/page-header";
import { WhatsAppLogo } from "@/components/whatsapp-logo";

interface SummaryData {
  totalUsers: number;
  totalCourses: number;
  activeCohorts: number;
  totalEnrollments: number;
  totalRevenue: Money;
  pendingPayments: number;
}

interface MonthlyMetric {
  label: string;
  count?: number;
  total?: Money;
}

interface CourseRanking {
  name: string;
  totalEnrollments: number;
}

interface AttendanceSummary {
  id: string;
  name: string;
  attendanceRate: number;
  totalStudents: number;
}

interface PaymentMethodSummary {
  method: string;
  count: number;
}

interface ConversionSummary {
  days: number;
  funnel: Array<{ event: string; count: number }>;
  landingToCheckoutRate: number;
  checkoutConversionRate: number;
  whatsappClicks: number;
  failures: number;
  pendingPayments: number;
  completedRevenue: Money;
}

interface ProgramConversion {
  courseId: string;
  courseName: string;
  programViews: number;
  checkoutStarts: number;
  completedPayments: number;
  conversionRate: number;
}

interface TestimonialModeration {
  id: string;
  score: number;
  comment: string | null;
  isPublished: boolean;
  createdAt: string;
  student: { firstName: string; lastName: string; email: string };
  teacher?: { firstName: string; lastName: string };
  cohort: { name: string; course: { id: string; name: string } };
}

interface RetentionData {
  days: number;
  summary: { enrolled: number; active: number; completed: number; atRisk: number; retention7d: number; retention30d: number };
  cohorts: Array<{ cohortId: string; cohortName: string; courseName: string; enrolled: number; averageProgress: number; atRisk: number; completed: number }>;
}

interface OperationalOverview {
  notificationDeliveries: Array<{ channel: string; status: string; count: number }>;
}

const deliveryChannels: Record<string, string> = {
  INTERNAL: "Campus",
  EMAIL: "Correo electrónico",
  WHATSAPP: "WhatsApp",
  WHATSAPP_ADMISSIONS: "WhatsApp de Admisión",
  PUSH: "Notificaciones del dispositivo",
};

const deliveryStatuses: Record<string, { label: string; className: string }> = {
  SENT: { label: "Enviado", className: "bg-[var(--success)] text-[var(--success-foreground)]" },
  FAILED: { label: "Fallido", className: "bg-[var(--error-surface)] text-[var(--error-text)]" },
  PENDING: { label: "Pendiente", className: "bg-[var(--warning)] text-[var(--warning-foreground)]" },
  UNCERTAIN: { label: "Sin confirmación", className: "bg-[var(--warning)] text-[var(--warning-foreground)]" },
  SKIPPED: { label: "Omitido", className: "bg-muted text-muted-foreground" },
};

interface FinancialProfitability {
  revenue: string;
  costs: string;
  profit: string;
  margin: number;
  projectedRevenue: string;
  costsCount: number;
}

interface OperatingCost { id: string; label: string; amount: string | number; periodStart: string; notes?: string | null; course?: { name: string } | null; cohort?: { name: string } | null }

const COLORS = ['#174C72', '#6D28D9', '#047857', '#B45309', '#0891B2', '#526D82'];

export default function ReportsPage() {
  const [error, setError] = useState("");
  const [staticErrors, setStaticErrors] = useState<string[]>([]);
  const [periodReport, setPeriodReport] = useState<{
    query: string;
    summary: PromiseSettledResult<SummaryData>;
    enrollments: PromiseSettledResult<MonthlyMetric[]>;
    revenue: PromiseSettledResult<MonthlyMetric[]>;
  } | null>(null);
  const periodRequest = useRef(0);
  const [coursesRanking, setCoursesRanking] = useState<CourseRanking[]>([]);
  const [attendance, setAttendance] = useState<AttendanceSummary[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodSummary[]>([]);
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [selectedCohortId, setSelectedCohortId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [conversion, setConversion] = useState<ConversionSummary | null>(null);
  const [programConversion, setProgramConversion] = useState<ProgramConversion[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialModeration[]>([]);
  const [updatingTestimonial, setUpdatingTestimonial] = useState<string | null>(null);
  const [retention, setRetention] = useState<RetentionData | null>(null);
  const [operations, setOperations] = useState<OperationalOverview | null>(null);
  const periodParams = new URLSearchParams();
  if (startDate) periodParams.set("startDate", startDate);
  if (endDate) periodParams.set("endDate", endDate);
  const reportQuery = periodParams.size ? `?${periodParams}` : "";
  const currentReport = periodReport?.query === reportQuery ? periodReport : null;
  const summary = currentReport?.summary.status === "fulfilled" ? currentReport.summary.value : null;
  const enrollments = currentReport?.enrollments.status === "fulfilled" ? currentReport.enrollments.value : [];
  const revenue = currentReport?.revenue.status === "fulfilled" ? currentReport.revenue.value : [];
  const periodError = (result?: PromiseSettledResult<unknown>) => result?.status === "rejected" ? getErrorMessage(result.reason, "Intenta cargar el informe nuevamente.") : "";
  const financialReport = useRemoteData<FinancialProfitability>(`/reports/financial-profitability${reportQuery}`);
  const operatingCosts = useRemoteData<OperatingCost[]>("/reports/operating-costs");
  const financial = financialReport.data;
  const costs = operatingCosts.data ?? [];
  const confirm = useConfirm();
  const [costError, setCostError] = useState("");
  const [costForm, setCostForm] = useState(() => ({ label: "", amount: "", periodStart: campusDateInputValue(), notes: "" }));
  const [savingCost, setSavingCost] = useState(false);
  const [deletingCostId, setDeletingCostId] = useState<string | null>(null);

  const loadStaticData = async () => {
    const sections = [
      { path: "/reports/courses-ranking", label: "cursos populares", apply: setCoursesRanking },
      { path: "/reports/attendance-summary", label: "asistencia", apply: setAttendance },
      { path: "/reports/payment-methods", label: "métodos de pago", apply: setPaymentMethods },
      { path: "/academic/cohorts", label: "ediciones", apply: (data: Cohort[]) => setCohorts(data ?? []) },
      { path: "/analytics/conversion?days=30", label: "conversión", apply: setConversion },
      { path: "/analytics/conversion-by-program?days=30", label: "conversión por programa", apply: (data: ProgramConversion[]) => setProgramConversion(data ?? []) },
      { path: "/academic/testimonials", label: "testimonios", apply: (data: TestimonialModeration[]) => setTestimonials(data ?? []) },
      { path: "/analytics/retention?days=180", label: "retención", apply: setRetention },
      { path: "/analytics/operational-overview?days=30", label: "operaciones", apply: setOperations },
    ];
    setStaticErrors([]);
    const results = await Promise.allSettled(sections.map(async (section) => {
      section.apply(await fetchApi(section.path));
    }));
    setStaticErrors(results.flatMap((result, index) => result.status === "rejected" ? [sections[index].label] : []));
  };

  const loadDateFilteredData = async () => {
    const request = ++periodRequest.current;
    setPeriodReport(null);
    const [summary, enrollments, revenue] = await Promise.allSettled([
      fetchApi(`/reports/summary${reportQuery}`),
      fetchApi(`/reports/enrollments-by-month${reportQuery}`),
      fetchApi(`/reports/revenue-by-month${reportQuery}`),
    ]);
    if (request !== periodRequest.current) return;
    setPeriodReport({ query: reportQuery, summary, enrollments, revenue });
  };

  const toggleTestimonial = async (testimonial: TestimonialModeration) => {
    setUpdatingTestimonial(testimonial.id);
    try {
      await fetchApi(`/academic/testimonials/${testimonial.id}/publish`, {
        method: "PATCH",
        body: JSON.stringify({ isPublished: !testimonial.isPublished }),
      });
      setTestimonials((items) => items.map((item) => item.id === testimonial.id ? { ...item, isPublished: !item.isPublished } : item));
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingTestimonial(null);
    }
  };

  const loadStaticDataEffect = useEffectEvent(loadStaticData);
  const loadDateFilteredDataEffect = useEffectEvent(loadDateFilteredData);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadStaticDataEffect();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadDateFilteredDataEffect();
    }, 0);
    const activeRequest = periodRequest;
    return () => {
      window.clearTimeout(timeoutId);
      activeRequest.current++;
    };
  }, [startDate, endDate]);

  const handleExport = (type: "students" | "grades" | "attendance" | "payments") => {
    if (type !== "payments" && !selectedCohortId) return;
    const params = new URLSearchParams();
    if (type !== "payments") params.set("cohortId", selectedCohortId);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    const sheet = { students: "Estudiantes", grades: "Notas", attendance: "Asistencia", payments: "Pagos" }[type];
    void downloadReport(
      `/reports/export/${type}?${params.toString()}`,
      `reporte-${sheet.toLowerCase()}`, sheet,
    ).catch(() => setError("No se pudo descargar el reporte."));
  };

  const saveCost = async (event: FormEvent) => {
    event.preventDefault();
    if (!costForm.label.trim() || Number(costForm.amount) <= 0) return;
    setCostError("");
    setSavingCost(true);
    try {
      await fetchApi("/reports/operating-costs", { method: "POST", body: JSON.stringify({ label: costForm.label, amount: Number(costForm.amount), periodStart: costForm.periodStart, notes: costForm.notes }) });
      setCostForm((current) => ({ ...current, label: "", amount: "", notes: "" }));
    } catch (error) {
      setCostError(getErrorMessage(error, "No se pudo registrar el costo."));
    } finally { setSavingCost(false); }
  };

  const deleteCost = async (costId: string) => {
    if (!await confirm({ title: "Eliminar costo operativo", description: "El costo se retirará del cálculo de rentabilidad.", confirmLabel: "Eliminar costo" })) return;
    setCostError("");
    setDeletingCostId(costId);
    try {
      await fetchApi(`/reports/operating-costs/${costId}`, { method: "DELETE" });
    } catch (err) {
      setCostError(getErrorMessage(err, "No se pudo eliminar el costo."));
    } finally {
      setDeletingCostId(null);
    }
  };

  const kpis = summary ? [
    { label: "Ingresos Totales", value: `S/ ${formatMoney(summary.totalRevenue)}`, icon: DollarSign, color: "text-[var(--success-foreground)]", bg: "bg-[var(--success)]" },
    { label: "Matrículas", value: summary.totalEnrollments, icon: Users, color: "text-primary", bg: "bg-primary/10" },
    { label: "Cursos Activos", value: summary.totalCourses, icon: BookOpen, color: "text-primary", bg: "bg-primary/10" },
    { label: "Ediciones en Curso", value: summary.activeCohorts, icon: Calendar, color: "text-[var(--hero-accent)]", bg: "bg-[var(--hero-accent)]/10" },
    { label: "Usuarios Reg.", value: summary.totalUsers, icon: Activity, color: "text-primary", bg: "bg-primary/10" },
    { label: "Pagos Pendientes", value: summary.pendingPayments, icon: TrendingUp, color: "text-[var(--warning-foreground)]", bg: "bg-[var(--warning)]" },
  ] : [];

  // Custom tooltip formating
  const formatCurrency = (value: number) => `S/ ${value.toFixed(2)}`;
  const revenueChartData = revenue.map((item) => ({
    ...item,
    total: moneyToNumber(item.total),
  }));

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Inteligencia operativa" title="Reportes y estadísticas" description="Analiza el rendimiento académico, comercial y financiero de la academia." />
      {error && <p role="alert" className="workspace-note">{error}</p>}
      {staticErrors.length > 0 && <div role="alert" className="workspace-note flex flex-wrap items-center justify-between gap-3"><span>No pudimos cargar {staticErrors.join(", ")}.</span><Button type="button" variant="outline" size="sm" onClick={() => void loadStaticData()}>Reintentar</Button></div>}

      <section className="rounded-xl border border-primary/20 bg-primary/[0.04] p-5" aria-labelledby="report-filters-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 id="report-filters-title" className="text-base font-semibold">Filtros del periodo</h2><p className="mt-1 text-sm text-muted-foreground">Aplican a los indicadores, gráficos y exportaciones disponibles.</p></div>
          <div className="flex flex-wrap gap-3"><label className="text-xs font-semibold text-muted-foreground">Desde<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal text-foreground" /></label><label className="text-xs font-semibold text-muted-foreground">Hasta<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal text-foreground" /></label><button type="button" onClick={() => { setStartDate(""); setEndDate(""); }} className="self-end rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold hover:bg-muted">Limpiar</button></div>
        </div>
      </section>

      {/* KPIs */}
      <DataSection loading={!currentReport} error={periodError(currentReport?.summary)} reload={loadDateFilteredData} label="los indicadores del periodo">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map((kpi, i) => (
          <div key={i} className="p-4 rounded-xl border border-border/50 bg-card glass flex flex-col items-center justify-center text-center">
            <div className={`p-3 rounded-full ${kpi.bg} mb-3`}>
              <kpi.icon className={`h-5 w-5 ${kpi.color}`} />
            </div>
            <p className="text-2xl font-bold leading-none">{kpi.value}</p>
            <p className="text-xs text-muted-foreground mt-1 uppercase tracking-wider font-semibold">{kpi.label}</p>
          </div>
        ))}
      </div>
      </DataSection>

      <WorkspaceTabs label="Áreas de reportes" tabs={[
        { id: "overview", label: "Gráficos y exportación", content: <>
<div className="grid lg:grid-cols-2 gap-8">
        {/* Ingresos por Mes */}
        <div className="p-6 rounded-xl border border-border/50 bg-card glass">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-[var(--success-foreground)]" /> Ingresos por Mes
          </h3>
          <DataSection loading={!currentReport} error={periodError(currentReport?.revenue)} reload={loadDateFilteredData} label="los ingresos por mes">
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <YAxis tickFormatter={(val) => `S/${val}`} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <Tooltip 
                  formatter={(value) => [formatCurrency(Number(value || 0)), "Ingresos"]}
                  contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }}
                />
                <Bar dataKey="total" fill="var(--primary)" radius={[4, 4, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          </DataSection>
        </div>

        {/* Matrículas por Mes */}
        <div className="p-6 rounded-xl border border-border/50 bg-card glass">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" /> Matrículas en el Tiempo
          </h3>
          <DataSection loading={!currentReport} error={periodError(currentReport?.enrollments)} reload={loadDateFilteredData} label="las matrículas por mes">
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={enrollments}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }}
                />
                <Line type="monotone" dataKey="count" name="Matrículas" stroke="var(--primary)" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          </DataSection>
        </div>

        {/* Cursos Populares */}
        <div className="p-6 rounded-xl border border-border/50 bg-card glass">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" /> Top Cursos Populares
          </h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={coursesRanking} layout="vertical" margin={{ left: 0, right: 30, top: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <YAxis dataKey="name" type="category" width={120} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }}
                />
                <Bar dataKey="totalEnrollments" name="Matrículas" fill="var(--primary)" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Métodos de Pago y Asistencia */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Métodos de Pago */}
          <div className="p-6 rounded-xl border border-border/50 bg-card glass flex flex-col">
            <h3 className="text-lg font-bold mb-2 flex items-center gap-2">
              <Activity className="h-5 w-5 text-orange-500" /> Métodos de Pago
            </h3>
            <div className="flex-1 min-h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentMethods}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="count"
                    nameKey="method"
                  >
                    {paymentMethods.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: 'var(--card)', borderRadius: '8px', border: '1px solid var(--border)' }} />
                  <Legend verticalAlign="bottom" height={36} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Asistencia Resumen */}
          <div className="p-6 rounded-xl border border-border/50 bg-card glass flex flex-col">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" /> Tasa de Asistencia
            </h3>
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain pr-2 custom-scrollbar">
              {attendance.map((cohort) => (
                <div key={cohort.id} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium truncate mr-2" title={cohort.name}>{cohort.name}</span>
                    <span className="font-bold tabular-nums shrink-0">{cohort.attendanceRate}%</span>
                  </div>
                  <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full ${cohort.attendanceRate >= 80 ? 'bg-[var(--success-foreground)]' : cohort.attendanceRate >= 60 ? 'bg-[var(--warning-foreground)]' : 'bg-[var(--error-text)]'}`}
                      style={{ width: `${cohort.attendanceRate}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground text-right tabular-nums">{cohort.totalStudents} estudiantes</p>
                </div>
              ))}
              {attendance.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">No hay datos de asistencia</p>
              )}
            </div>
          </div>
        </div>

        {/* Centro de Exportación */}
        <div className="p-6 rounded-xl border border-border/50 bg-card glass">
          <h3 className="text-lg font-bold mb-2 flex items-center gap-2">
            <Download className="h-5 w-5 text-primary" /> Centro de Exportación de Datos
          </h3>
          <p className="text-sm text-muted-foreground mb-6">
            Exporta información académica por edición o el consolidado financiero general en un libro de Excel (.xlsx).
          </p>
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-0 basis-full lg:flex-1">
              <label htmlFor="export-cohort" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">
                Seleccionar Edición
              </label>
              <select
                id="export-cohort"
                value={selectedCohortId}
                onChange={(e) => setSelectedCohortId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-background border border-border text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
              >
                <option value="">-- Elige una Edición --</option>
                {cohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.course?.name || "Sin curso"})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleExport("payments")}
                className="px-4 py-2.5 rounded-lg border border-primary/40 text-primary font-medium hover:bg-primary/10 text-sm transition-colors"
              >
                Pagos
              </button>
              <button
                disabled={!selectedCohortId}
                onClick={() => handleExport("students")}
                className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/95 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Alumnos
              </button>
              <button
                disabled={!selectedCohortId}
                onClick={() => handleExport("grades")}
                className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/95 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Calificaciones
              </button>
              <button
                disabled={!selectedCohortId}
                onClick={() => handleExport("attendance")}
                className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/95 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Asistencia
              </button>
            </div>
          </div>
        </div>
      </div>
</> },
        { id: "finance", label: "Finanzas y costos", content: <>
          <DataSection {...financialReport} loading={!currentReport || financialReport.loading} label="la rentabilidad">
            {financial && (
              <section className="rounded-xl border border-border/50 bg-card p-5 sm:p-6" aria-labelledby="financial-title">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 id="financial-title" className="text-lg font-bold">Rentabilidad financiera</h2>
                    <p className="text-sm text-muted-foreground">Ingresos cobrados menos costos operativos registrados.</p>
                  </div>
                  <span className="rounded-full bg-[var(--info)] px-3 py-1 text-sm font-semibold tabular-nums text-[var(--info-foreground)]">{financial.costsCount} costos cargados</span>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    { label: "Ingresos", value: `S/ ${financial.revenue}`, tone: "bg-[var(--success)] text-[var(--success-foreground)]" },
                    { label: "Costos", value: `S/ ${financial.costs}`, tone: "bg-[var(--error-surface)] text-[var(--error-text)]" },
                    { label: "Utilidad", value: `S/ ${financial.profit}`, tone: "bg-[var(--info)] text-[var(--info-foreground)]" },
                    { label: "Margen", value: `${financial.margin}%`, tone: "bg-muted/60 text-foreground" },
                    { label: "Proyección activa", value: `S/ ${financial.projectedRevenue}`, tone: "bg-[var(--warning)] text-[var(--warning-foreground)]" },
                  ].map(({ label, value, tone }) => (
                    <div key={label} className={`rounded-xl p-4 ${tone}`}>
                      <p className="text-xs font-medium">{label}</p>
                      <p className="text-xl font-bold tabular-nums">{value}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </DataSection>
          <section className="mt-5 space-y-4 rounded-xl border border-border/50 bg-card p-5 sm:p-6" aria-labelledby="costs-title">
            <h2 id="costs-title" className="text-lg font-bold">Costos operativos</h2>
            {costError && <p role="alert" className="workspace-note">{costError}</p>}
            <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
              <form onSubmit={saveCost} className="rounded-xl border border-dashed border-border p-4">
                <h3 className="font-semibold">Registrar costo</h3>
                <div className="mt-3 grid gap-3">
                  <label className="grid gap-1.5 text-sm">Concepto del costo<input placeholder="Ej. Licencia de plataforma" value={costForm.label} onChange={(event) => setCostForm({ ...costForm, label: event.target.value })} className="rounded-lg border border-border bg-background px-3 py-2 text-base" required /></label>
                  <label className="grid gap-1.5 text-sm">Monto del costo (S/)<input type="number" min="0.01" step="0.01" value={costForm.amount} onChange={(event) => setCostForm({ ...costForm, amount: event.target.value })} className="rounded-lg border border-border bg-background px-3 py-2 text-base" required /></label>
                  <label className="grid gap-1.5 text-sm">Fecha inicial del costo<input type="date" value={costForm.periodStart} onChange={(event) => setCostForm({ ...costForm, periodStart: event.target.value })} className="rounded-lg border border-border bg-background px-3 py-2 text-base" required /></label>
                  <label className="grid gap-1.5 text-sm">Nota del costo (opcional)<input value={costForm.notes} onChange={(event) => setCostForm({ ...costForm, notes: event.target.value })} className="rounded-lg border border-border bg-background px-3 py-2 text-base" /></label>
                  <Button type="submit" disabled={savingCost}>{savingCost ? "Guardando…" : "Registrar costo"}</Button>
                </div>
              </form>
              <div>
                <h3 className="mb-3 font-semibold">Costos registrados</h3>
                <DataSection {...operatingCosts} label="los costos registrados">
                  {costs.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay costos registrados.</p> : (
                    <ul className="max-h-64 space-y-2 overflow-y-auto overscroll-contain">
                      {costs.slice(0, 10).map((cost) => (
                        <li key={cost.id} className="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3">
                          <div className="min-w-0">
                            <p className="break-words font-semibold">{cost.label}</p>
                            <p className="text-sm text-muted-foreground">{formatCourseDate(cost.periodStart)}{cost.course ? ` · ${cost.course.name}` : ""}{cost.cohort ? ` · ${cost.cohort.name}` : ""}</p>
                            {cost.notes && <p className="mt-1 break-words text-sm text-muted-foreground">{cost.notes}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-semibold tabular-nums">S/ {formatMoney(cost.amount)}</span>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar costo ${cost.label}`} disabled={deletingCostId === cost.id} onClick={() => void deleteCost(cost.id)}><Trash2 className="size-4" /></Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </DataSection>
              </div>
            </div>
          </section>
</> },
        { id: "academic", label: "Seguimiento académico", content: <>
{retention && (
        <section className="rounded-xl border border-border/50 bg-card p-6" aria-labelledby="retention-title">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><h3 id="retention-title" className="text-lg font-bold">Retención y riesgo académico</h3><p className="text-sm text-muted-foreground">Seguimiento de estudiantes matriculados durante los últimos {retention.days} días.</p></div><div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-[var(--success)] px-3 py-1 font-semibold tabular-nums text-[var(--success-foreground)]">Retención 7 días: {retention.summary.retention7d}%</span><span className="rounded-full bg-[var(--info)] px-3 py-1 font-semibold tabular-nums text-[var(--info-foreground)]">Retención 30 días: {retention.summary.retention30d}%</span></div></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-4"><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Matriculados</p><p className="mt-1 text-2xl font-bold tabular-nums">{retention.summary.enrolled}</p></div><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Activos</p><p className="mt-1 text-2xl font-bold tabular-nums">{retention.summary.active}</p></div><div className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Completados</p><p className="mt-1 text-2xl font-bold tabular-nums">{retention.summary.completed}</p></div><div className="rounded-lg bg-[var(--warning)] p-3"><p className="text-xs font-medium text-[var(--warning-foreground)]">En riesgo</p><p className="mt-1 text-2xl font-bold tabular-nums text-[var(--warning-foreground)]">{retention.summary.atRisk}</p></div></div>
          <div className="mt-5 overflow-x-auto"><table data-mobile-records className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="px-3 py-3">Edición</th><th className="px-3 py-3">Matriculados</th><th className="px-3 py-3">Avance promedio</th><th className="px-3 py-3">En riesgo</th><th className="px-3 py-3">Completados</th></tr></thead><tbody className="divide-y divide-border">{retention.cohorts.slice(0, 8).map((cohort) => <tr key={cohort.cohortId}><th data-label="Edición" className="px-3 py-3 font-semibold [overflow-wrap:anywhere]">{cohort.courseName}<span className="block text-xs font-normal text-muted-foreground">{cohort.cohortName}</span></th><td data-label="Matriculados" className="px-3 py-3 tabular-nums">{cohort.enrolled}</td><td data-label="Avance promedio" className="px-3 py-3"><div className="flex items-center gap-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${cohort.averageProgress}%` }} /></div><span className="tabular-nums">{cohort.averageProgress}%</span></div></td><td data-label="En riesgo" className="px-3 py-3 font-semibold tabular-nums text-[var(--warning-foreground)]">{cohort.atRisk}</td><td data-label="Completados" className="px-3 py-3 tabular-nums">{cohort.completed}</td></tr>)}</tbody></table>{retention.cohorts.length === 0 && <p className="py-5 text-sm text-muted-foreground">Aún no hay matriculas maduras para analizar.</p>}</div>
        </section>
      )}
</> },
        { id: "sales", label: "Conversión comercial", content: <>
{conversion && (
        <section className="rounded-xl border border-border/50 bg-card p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="text-lg font-bold">Embudo comercial</h3>
              <p className="text-sm text-muted-foreground">Sesiones únicas durante los últimos {conversion.days} días.</p>
            </div>
            <div className="flex gap-5 text-sm tabular-nums">
              <span><strong>{conversion.landingToCheckoutRate}%</strong> visita → checkout</span>
              <span><strong>{conversion.checkoutConversionRate}%</strong> checkout → pago</span>
            </div>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-5">
            {conversion.funnel.map((step, index) => {
              const labels: Record<string, string> = {
                LANDING_VIEW: "Visitas",
                PROGRAM_VIEW: "Vieron programa",
                CHECKOUT_STARTED: "Iniciaron checkout",
                CHECKOUT_CREATED: "Generaron pago",
                PAYMENT_COMPLETED: "Pagaron",
              };
              return (
                <div key={step.event} className="relative rounded-lg border border-border bg-background p-4">
                  <p className="text-2xl font-bold tabular-nums">{step.count}</p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">{labels[step.event] || step.event}</p>
                  {index < conversion.funnel.length - 1 && <span className="absolute -right-2 top-1/2 z-10 hidden text-muted-foreground sm:block">→</span>}
                </div>
              );
            })}
          </div>
          <div className="mt-5 grid gap-3 text-sm sm:grid-cols-4">
            <div className="rounded-lg bg-muted/40 p-3 flex items-center justify-between gap-2"><span className="inline-flex items-center gap-2 text-muted-foreground"><WhatsAppLogo className="h-5 w-5" />WhatsApp</span><strong className="tabular-nums">{conversion.whatsappClicks}</strong></div>
            <div className="rounded-lg bg-muted/40 p-3 flex items-center justify-between gap-2"><span className="text-muted-foreground">Fallos</span><strong className="tabular-nums">{conversion.failures}</strong></div>
            <div className="rounded-lg bg-muted/40 p-3 flex items-center justify-between gap-2"><span className="text-muted-foreground">Pagos pendientes</span><strong className="tabular-nums">{conversion.pendingPayments}</strong></div>
            <div className="rounded-lg bg-muted/40 p-3 flex items-center justify-between gap-2"><span className="text-muted-foreground">Ingresos del periodo</span><strong className="tabular-nums whitespace-nowrap">S/ {formatMoney(conversion.completedRevenue)}</strong></div>
          </div>
        </section>
      )}
<section className="rounded-xl border border-border/50 bg-card p-6" aria-labelledby="program-conversion-title">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h3 id="program-conversion-title" className="text-lg font-bold">Conversión por programa</h3><p className="text-sm text-muted-foreground">Identifica qué programas atraen visitas y cuáles convierten en matrículas.</p></div>
          <span className="text-xs text-muted-foreground">Últimos 30 días</span>
        </div>
        {programConversion.length === 0 ? <p className="mt-5 rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Todavía no hay eventos suficientes asociados a programas.</p> : <div className="mt-5 overflow-x-auto"><table data-mobile-records className="w-full min-w-[620px] text-left text-sm"><thead className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground"><tr><th className="px-3 py-3">Programa</th><th className="px-3 py-3">Vistas</th><th className="px-3 py-3">Checkout</th><th className="px-3 py-3">Pagos</th><th className="px-3 py-3">Conversión</th></tr></thead><tbody className="divide-y divide-border">{programConversion.map((item) => <tr key={item.courseId}><th data-label="Programa" className="px-3 py-3 font-semibold [overflow-wrap:anywhere]">{item.courseName}</th><td data-label="Vistas" className="px-3 py-3 tabular-nums">{item.programViews}</td><td data-label="Checkout" className="px-3 py-3 tabular-nums">{item.checkoutStarts}</td><td data-label="Pagos" className="px-3 py-3 tabular-nums">{item.completedPayments}</td><td data-label="Conversión" className="px-3 py-3 font-bold tabular-nums text-primary">{item.conversionRate}%</td></tr>)}</tbody></table></div>}
      </section>
</> },
        { id: "community", label: "Comunicación y testimonios", content: <>
{operations && (
        <section className="rounded-xl border border-border/50 bg-card p-6" aria-labelledby="delivery-title">
          <div><h3 id="delivery-title" className="text-lg font-bold">Salud de notificaciones</h3><p className="text-sm text-muted-foreground">Estado de entregas por canal durante los últimos 30 días.</p></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {operations.notificationDeliveries.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay envíos registrados.</p> : operations.notificationDeliveries.map((item) => {
              const status = deliveryStatuses[item.status] ?? { label: item.status, className: "bg-muted text-muted-foreground" };
              return <div key={`${item.channel}-${item.status}`} className="rounded-lg border border-border/60 bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{deliveryChannels[item.channel] ?? item.channel}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span>
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">{item.count}</p>
              </div>;
            })}
          </div>
        </section>
      )}
<section className="rounded-xl border border-border/50 bg-card p-6" aria-labelledby="testimonials-title">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 id="testimonials-title" className="text-lg font-bold">Moderación de testimonios</h3>
            <p className="text-sm text-muted-foreground">Publica solo comentarios reales de estudiantes que hayan evaluado a su docente.</p>
          </div>
          <span className="text-xs tabular-nums text-muted-foreground">{testimonials.filter((item) => item.isPublished).length} publicados</span>
        </div>
        {testimonials.length === 0 ? (
          <p className="mt-5 rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">Todavía no hay evaluaciones con comentarios para moderar.</p>
        ) : (
          <div className="mt-5 space-y-3">
            {testimonials.map((testimonial) => (
              <article key={testimonial.id} className="flex flex-col gap-4 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    <span>{testimonial.cohort.course.name}</span>
                    <span className="text-muted-foreground">· {testimonial.cohort.name}</span>
                    <span className="inline-flex items-center gap-1 text-[var(--hero-accent)]"><Star className="h-4 w-4 fill-current" /> {testimonial.score}/5</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{testimonial.comment || "Sin comentario"}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{testimonial.student.firstName} {testimonial.student.lastName} · {testimonial.student.email}</p>
                  {testimonial.teacher && (
                    <p className="mt-1 text-xs text-muted-foreground">Docente evaluado {testimonial.teacher.firstName} {testimonial.teacher.lastName}</p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={updatingTestimonial === testimonial.id}
                  onClick={() => void toggleTestimonial(testimonial)}
                  className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${testimonial.isPublished ? "border border-border hover:bg-muted" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {updatingTestimonial === testimonial.id ? "Guardando..." : testimonial.isPublished ? "Ocultar" : "Publicar"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
</> }
      ]} />
    </div>
  );
}
