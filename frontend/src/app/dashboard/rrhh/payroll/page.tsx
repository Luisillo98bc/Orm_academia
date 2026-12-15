"use client";

import { StatusBadge } from "@/components/ui/status-badge";

import type { Payroll } from "@/types/domain";

import { useState, useEffect, useCallback } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Loader2, Calculator, CheckCircle, FileText, Download, FileSpreadsheet } from "lucide-react";
import { exportToExcel, downloadReport } from "@/lib/export-utils";
import { formatMoney, moneyToNumber } from "@/lib/money";
import { PageHeader } from "@/components/dashboard/page-header";
import { TablePagination } from "@/components/dashboard/table-pagination";
import { Input } from "@/components/ui/input";
import { SummaryStrip } from "@/components/dashboard/workspace-tabs";
import { useConfirm } from "@/components/confirm-provider";

export default function RrhhPayrollPage() {
  const confirm = useConfirm();
  const [payrolls, setPayrolls] = useState<Payroll[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState(0);
  const [periodTotal, setPeriodTotal] = useState("0");
  const [statusFilter, setStatusFilter] = useState("");
  const [payingId, setPayingId] = useState<string | null>(null);
  const pageSize = 20;
  const [period, setPeriod] = useState(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  );

  const loadPayrolls = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ period, page: String(page), limit: String(pageSize) });
      if (search.trim()) query.set("search", search.trim());
      const response = await fetchApi(`/rrhh/payroll?${query}`);
      const rows = response?.data || response || [];
      setPayrolls(rows);
      setTotal(response?.pagination?.total || rows.length);
      setPeriodTotal(response?.summary?.totalAmount || "0");
    } catch (err) {
      setError(getErrorMessage(err, "No se pudo cargar la nómina."));
    } finally {
      setLoading(false);
    }
  }, [page, period, search]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadPayrolls();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadPayrolls]);

  const handleGeneratePayroll = async () => {
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const generated = await fetchApi(`/rrhh/payroll/generate/${period}`, { method: "POST" });
      await loadPayrolls();
      setNotice(generated?.length ? `Se generaron ${generated.length} nóminas.` : "El periodo ya estaba generado o no tiene personal activo.");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "No se pudo generar la nómina."));
    } finally {
      setGenerating(false);
    }
  };

  const handlePay = async (id: string) => {
    if (!(await confirm({ title: "Registrar pago de nómina", description: "Confirma que el pago al trabajador ya se realizó. La nómina quedará marcada como pagada.", confirmLabel: "Registrar pago", destructive: false }))) return;
    setPayingId(id);
    setError("");
    setNotice("");
    try {
      const paidAt = new Date().toISOString();
      await fetchApi(`/rrhh/payroll/${id}/pay`, { method: "PATCH" });
      setPayrolls(prev => prev.map(p => p.id === id ? { ...p, status: 'PAID', paymentDate: paidAt } : p));
      setNotice("Pago registrado correctamente.");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "No se pudo registrar el pago."));
    } finally { setPayingId(null); }
  };

  const handleExport = () => {
    void downloadReport("/rrhh/export/payroll", "nominas", "Nóminas").catch(err => setError(getErrorMessage(err, "No se pudo exportar la nómina.")));
  };

  // Filtrar nóminas por el periodo seleccionado
  const filteredPayrolls = payrolls.filter(payroll => !statusFilter || payroll.status === statusFilter);
  const totalAmount = filteredPayrolls.reduce(
    (sum, payroll) => sum + moneyToNumber(payroll.totalAmount),
    0,
  );

  const handleExportExcel = () => {
    if (!filteredPayrolls.length) return;
    const exportData = filteredPayrolls.map((p) => ({
      Trabajador: `${p.worker?.user?.firstName} ${p.worker?.user?.lastName}`,
      Documento: p.worker?.dni || p.worker?.documentNumber || 'N/A',
      Periodo: p.period,
      'Sueldo Base (S/)': p.baseSalary,
      'Bonificaciones (S/)': p.bonuses,
      'Descuentos (S/)': p.deductions,
      'Total Neto (S/)': p.totalAmount,
      Estado: p.status === 'PAID' ? 'PAGADO' : 'PENDIENTE',
    }));
    void exportToExcel(exportData, `Nomina_${period}`, "Planilla").catch(err => setError(getErrorMessage(err, "No se pudo exportar la página.")));
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Recursos humanos" title="Nómina mensual" description="Genera y administra los pagos del personal de la academia." actions={<div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!filteredPayrolls.length || loading} onClick={handleExportExcel} className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-success-foreground" />
            Exportar página a Excel
          </Button>
          <Button variant="outline" onClick={handleExport} className="flex items-center gap-2">
            <Download className="h-4 w-4" />
            Exportar toda la nómina
          </Button>

          <input 
            aria-label="Periodo de nómina"
            type="month" 
            value={period}
            onChange={(e) => { setPeriod(e.target.value); setPage(1); }}
            className="flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm glass w-[150px]"
          />
          <Button onClick={handleGeneratePayroll} disabled={generating} className="flex items-center gap-2">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
            Generar Nómina
          </Button>
        </div>} />
      <SummaryStrip items={[{ label: "Personal del período", value: total }, { label: "Importe del período", value: `S/ ${formatMoney(periodTotal)}` }, { label: "Pagadas en esta página", value: payrolls.filter(payroll => payroll.status === "PAID").length }, { label: "Pendientes en esta página", value: payrolls.filter(payroll => payroll.status !== "PAID").length }]} />
      <label className="workspace-toolbar text-sm">Estado en esta página<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-2"><option value="">Todos</option><option value="PENDING">Pendiente</option><option value="PAID">Pagado</option><option value="ON_HOLD">En espera</option></select></label>

      {error && (
        <div role="alert" className="rounded-lg border border-[var(--error-text)]/25 bg-[var(--error-surface)] px-4 py-3 text-sm text-[var(--error-text)] ">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-success-foreground/25 bg-success px-4 py-3 text-sm text-success-foreground ">
          {notice}
        </div>
      )}

      <Input
        value={search}
        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        placeholder="Buscar trabajador por nombre o correo"
        aria-label="Buscar trabajador por nombre o correo"
      />

      {loading ? (
        <div className="flex justify-center p-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : filteredPayrolls.length === 0 ? (
        <div className="text-center p-12 border rounded-xl bg-card glass">
          <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-xl font-bold">No hay nómina generada</h3>
          <p className="text-muted-foreground mt-2">No se encontró nómina para el periodo {period}.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-primary/5 border border-primary/20 rounded-xl p-6 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-primary">Resumen del Periodo: {period}</h3>
              <p className="text-sm text-muted-foreground tabular-nums">{total} trabajadores procesados</p>
            </div>
            <div className="sm:text-right shrink-0">
              <p className="text-sm text-muted-foreground font-semibold">Total a Pagar</p>
              <h2 className="text-3xl font-bold font-mono tabular-nums">S/ {moneyToNumber(periodTotal || totalAmount).toFixed(2)}</h2>
            </div>
          </div>

          <div className="bg-card rounded-xl border border-border/50 overflow-hidden glass">
            <div className="overflow-x-auto">
              <table data-mobile-records className="w-full text-sm text-left">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-6 py-3 font-medium">Trabajador</th>
                    <th className="px-6 py-3 font-medium">Sueldo Base</th>
                    <th className="px-6 py-3 font-medium">Bonos</th>
                    <th className="px-6 py-3 font-medium">Dsctos</th>
                    <th className="px-6 py-3 font-medium font-bold text-foreground">Total Neto</th>
                    <th className="px-6 py-3 font-medium">Estado</th>
                    <th className="px-6 py-3 font-medium text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredPayrolls.map((payroll) => (
                    <tr key={payroll.id} className="hover:bg-muted/20 transition-colors">
                      <td data-label="Trabajador" className="px-6 py-4 font-medium [overflow-wrap:anywhere]">
                        {payroll.worker?.user?.firstName} {payroll.worker?.user?.lastName}
                      </td>
                      <td data-label="Sueldo Base" className="px-6 py-4 whitespace-nowrap tabular-nums">S/ {formatMoney(payroll.baseSalary)}</td>
                      <td data-label="Bonos" className="px-6 py-4 whitespace-nowrap tabular-nums text-[var(--success-foreground)]">+ {formatMoney(payroll.bonuses)}</td>
                      <td data-label="Dsctos" className="px-6 py-4 whitespace-nowrap tabular-nums text-[var(--error-text)]">- {formatMoney(payroll.deductions)}</td>
                      <td data-label="Total Neto" className="px-6 py-4 whitespace-nowrap font-bold font-mono tabular-nums">S/ {formatMoney(payroll.totalAmount)}</td>
                      <td data-label="Estado" className="px-6 py-4">
                        <StatusBadge tone={payroll.status === "PAID" ? "success" : "warning"}>
                          {payroll.status === "PAID" ? "PAGADO" : payroll.status === "ON_HOLD" ? "EN ESPERA" : "PENDIENTE"}
                        </StatusBadge>
                      </td>
                      <td data-label="Acción" className="px-6 py-4 text-right">
                        <Button 
                          size="sm" 
                          variant={payroll.status === 'PAID' ? 'outline' : 'default'} 
                          disabled={payroll.status === 'PAID' || payingId === payroll.id}
                          onClick={() => handlePay(payroll.id)}
                        >
                          <CheckCircle className="h-4 w-4 mr-2" /> Pagar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <TablePagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
