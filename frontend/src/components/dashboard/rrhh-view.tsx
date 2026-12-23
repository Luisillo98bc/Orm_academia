"use client";

import { downloadReport } from "@/lib/export-utils";

import { useEffect, useState } from "react";
import { fetchApi } from "@/lib/api";
import { subscribeLiveSync } from "@/lib/live-sync";
import {
  Users, DollarSign, AlertTriangle, Building2,
  TrendingUp, Clock, UserCheck, Palmtree, Download, RefreshCw
} from "lucide-react";
import type { Money } from "@/lib/money";
import { moneyToNumber } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricCard } from "@/components/dashboard/metric-card";
import Link from "next/link";
import { useRemoteData } from "@/lib/use-remote-data";
import type { EnrollmentPage } from "@/components/enrollments/model";
import type { Payment } from "@/types/domain";

interface RrhhStats {
  totalWorkers: number;
  activeWorkers: number;
  inactiveWorkers: number;
  onVacation: number;
  pendingPayrolls: number;
  paidPayrolls: number;
  totalPayrollPaid: Money;
  expiringContracts: { id: string; workerName: string; type: string; endDate: string }[];
  departments: { name: string; count: number }[];
}

export function RrhhView() {
  const [stats, setStats] = useState<RrhhStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [renderedAt, setRenderedAt] = useState(() => Date.now());
  const enrollments = useRemoteData<EnrollmentPage>("/academic/enrollment-management?status=PENDING_PAYMENT&limit=1");
  const payments = useRemoteData<{ data: Payment[]; pagination: { total: number } }>("/payments/pending?page=1&limit=1");

  const loadStats = async () => {
    setLoading(true);
    setError("");
    try {
      setStats(await fetchApi("/rrhh/stats"));
      setRenderedAt(Date.now());
    } catch {
      setError("No se pudieron cargar las métricas de RRHH.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadStats(), 0);
    const unsubscribe = subscribeLiveSync(() => void loadStats());
    return () => {
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, []);

  const payment = payments.data?.data?.[0];
  const enrollment = enrollments.data?.data?.[0];

  const kpis = stats ? [
    { label: "Trabajadores", value: stats.totalWorkers, icon: Users, tone: "info" as const, detail: "Total registrado" },
    { label: "Activos", value: stats.activeWorkers, icon: UserCheck, tone: "success" as const, detail: "Personal operativo" },
    { label: "Vacaciones", value: stats.onVacation, icon: Palmtree, tone: "warning" as const, detail: "Ausencias actuales" },
    { label: "Nóminas pendientes", value: stats.pendingPayrolls, icon: Clock, tone: "warning" as const, detail: "Requieren revisión" },
    { label: "Nóminas pagadas", value: stats.paidPayrolls, icon: DollarSign, tone: "success" as const, detail: "Procesadas" },
    { label: "Total pagado", value: `S/ ${moneyToNumber(stats.totalPayrollPaid).toLocaleString()}`, icon: TrendingUp, tone: "primary" as const, detail: "Acumulado" },
  ] : [];

  const deptColors = ["bg-primary", "bg-[var(--hero-accent)]", "bg-primary/70", "bg-stone-500", "bg-primary/45", "bg-stone-400"];
  const totalDept = stats?.departments.reduce((sum, d) => sum + d.count, 0) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Gestión de personas" title="Panel de recursos humanos" description="Supervisa el personal, las ausencias y el estado de las nóminas." actions={<Button
          onClick={() => void downloadReport("/rrhh/export/payroll", "nominas", "Nóminas").catch(() => setError("No se pudo exportar la nómina."))}
          className="gap-2"
        >
          <Download className="h-4 w-4" />
          Descargar nóminas en Excel
        </Button>} />

      {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--error-text)]/25 bg-[var(--error-surface)] p-4 text-sm text-[var(--error-text)]"><span>{error}</span><Button variant="outline" size="sm" onClick={() => void loadStats()} className="gap-2"><RefreshCw className="h-3.5 w-3.5" /> Reintentar</Button></div>}

      <section aria-labelledby="hr-today" className="space-y-3">
        <h2 id="hr-today" className="text-xl font-semibold">Requiere atención</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Matrículas pendientes de pago</h3>
            <p className="text-sm text-muted-foreground">{enrollments.loading ? "Consultando…" : enrollments.data?.pagination ? `${enrollments.data.pagination.total} pendientes` : "No se pudieron consultar"}</p>
            <Link className="text-sm font-semibold text-primary hover:underline" href={enrollment ? `/dashboard/rrhh/enrollments?${new URLSearchParams({ status: "PENDING_PAYMENT", enrollment: enrollment.id, search: enrollment.user.email })}` : "/dashboard/rrhh/enrollments?status=PENDING_PAYMENT"}>{enrollment ? "Revisar primera matrícula" : "Ver matrículas"}</Link>
          </div>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Pagos por validar</h3>
            <p className="text-sm text-muted-foreground">{payments.loading ? "Consultando…" : payments.data?.pagination ? `${payments.data.pagination.total} pendientes` : "No se pudieron consultar"}</p>
            <Link className="text-sm font-semibold text-primary hover:underline" href={payment ? `/dashboard/payments?search=${payment.id}` : "/dashboard/payments"}>{payment ? "Revisar primer pago" : "Ver pagos"}</Link>
          </div>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Nóminas pendientes</h3>
            <p className="text-sm text-muted-foreground">{stats ? `${stats.pendingPayrolls} pendientes` : loading ? "Consultando…" : "No se pudieron consultar"}</p>
            <Link className="text-sm font-semibold text-primary hover:underline" href="/dashboard/rrhh/payroll">Ver nóminas</Link>
          </div>
        </div>
      </section>

      {loading && <p role="status" className="text-sm text-muted-foreground">Cargando indicadores de personal…</p>}
      {stats && <>
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi) => <MetricCard key={kpi.label} {...kpi} />)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Distribución por Departamento */}
        <div className="dashboard-panel p-6">
          <div className="flex items-center gap-2 mb-4">
            <Building2 className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">Distribución por Departamento</h3>
          </div>
          <div className="space-y-3">
            {stats.departments.map((dept, i) => {
              const pct = totalDept > 0 ? Math.round((dept.count / totalDept) * 100) : 0;
              return (
                <div key={dept.name} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{dept.name}</span>
                    <span className="text-muted-foreground tabular-nums">{dept.count} ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-[var(--ease-out)] ${deptColors[i % deptColors.length]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {stats.departments.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No hay datos de departamentos</p>
            )}
          </div>
        </div>

        {/* Contratos por Vencer */}
        <div className="dashboard-panel p-6">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="h-5 w-5 text-warning-foreground" />
            <h3 className="font-semibold">Contratos Próximos a Vencer</h3>
            <span className="text-xs bg-warning text-warning-foreground px-2 py-0.5 rounded-full font-medium">
              {stats.expiringContracts.length}
            </span>
          </div>
          <div className="space-y-2">
            {stats.expiringContracts.map((c) => {
              const daysLeft = Math.ceil(
                (new Date(c.endDate).getTime() - renderedAt) / (1000 * 60 * 60 * 24)
              );
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border/30"
                >
                  <div>
                    <p className="text-sm font-medium">{c.workerName}</p>
                    <p className="text-xs text-muted-foreground">{c.type}</p>
                  </div>
                  <span className={`text-xs font-semibold px-2 py-1 rounded-full ${
                    daysLeft <= 7
                      ? "bg-[var(--error-surface)] text-[var(--error-text)]"
                      : daysLeft <= 14
                      ? "bg-warning text-warning-foreground"
                      : "bg-primary/10 text-primary"
                  }`}>
                    {daysLeft} días
                  </span>
                </div>
              );
            })}
            {stats.expiringContracts.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                No hay contratos próximos a vencer
              </p>
            )}
          </div>
        </div>
      </div>
      </>}
    </div>
  );
}
