"use client";

import { useState, useEffect, useEffectEvent, useRef } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { CAMPUS_TIME_ZONE, campusDateInputValue } from "@/lib/course-date";
import {
  Loader2,
  CalendarDays,
  UserCheck,
  UserX,
  Clock,
  Briefcase,
  Plane,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/dashboard/page-header";
import { SummaryStrip, WorkspaceTabs } from "@/components/dashboard/workspace-tabs";
import { MonthlyAttendance } from "@/components/rrhh/monthly-attendance";
import { StatusBadge } from "@/components/ui/status-badge";

interface WorkerAttendance {
  worker: {
    id: string;
    name: string;
    department: string;
    position: string;
  };
  attendance: {
    id: string;
    status: string;
    checkInTime?: string | null;
    observation?: string | null;
  } | null;
}

export default function AttendancePage() {
  const [date, setDate] = useState(() => campusDateInputValue());
  const [data, setData] = useState<WorkerAttendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const attendanceRequest = useRef(0);
  const saving = useRef(false);
  const visibleData = data.filter(item => `${item.worker.name} ${item.worker.department} ${item.worker.position}`.toLowerCase().includes(search.toLowerCase()) && (!statusFilter || (item.attendance?.status || "UNMARKED") === statusFilter));

  const loadAttendance = async () => {
    const request = ++attendanceRequest.current;
    setLoading(true);
    try {
      const res = await fetchApi(`/rrhh/attendance?date=${date}`);
      if (request !== attendanceRequest.current) return;
      setData(res || []);
      setError("");
    } catch (err: unknown) {
      if (request === attendanceRequest.current) {
        setError(getErrorMessage(err, "No se pudo cargar la asistencia."));
      }
    } finally {
      if (request === attendanceRequest.current) setLoading(false);
    }
  };

  const loadAttendanceEffect = useEffectEvent(loadAttendance);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadAttendanceEffect();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [date]);

  const handleMarkAttendance = async (workerId: string, status: string) => {
    if (saving.current || loading) return;
    saving.current = true;
    setMarkingId(workerId);
    setError("");
    setNotice("");
    try {
      const attendance: NonNullable<WorkerAttendance["attendance"]> = await fetchApi(`/rrhh/attendance`, {
        method: "POST",
        body: JSON.stringify({
          workerId,
          date,
          status,
        }),
      });
      setData(prev => prev.map(item => item.worker.id === workerId ? { ...item, attendance } : item));
      setNotice("Asistencia actualizada correctamente.");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "No se pudo guardar la asistencia."));
    } finally {
      saving.current = false;
      setMarkingId(null);
    }
  };

  const getStatusBadge = (status?: string) => {
    if (!status) return <StatusBadge tone="neutral">Sin marcar</StatusBadge>;
    switch (status) {
      case "PRESENT":
        return <StatusBadge tone="success" icon={UserCheck}>Presente</StatusBadge>;
      case "LATE":
        return <StatusBadge tone="warning" icon={Clock}>Tarde</StatusBadge>;
      case "ABSENT":
        return <StatusBadge tone="error" icon={UserX}>Ausente</StatusBadge>;
      case "EXCUSED":
        return <StatusBadge tone="info" icon={Briefcase}>Permiso</StatusBadge>;
      case "VACATION":
        return <StatusBadge tone="info" icon={Plane}>Vacaciones</StatusBadge>;
      default:
        return <StatusBadge tone="neutral">{status}</StatusBadge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Recursos humanos" title="Control de asistencia" description="Registra la asistencia diaria del personal activo." actions={<div className="flex items-center gap-2 rounded-xl border border-border/50 bg-card p-2 shadow-sm">
          <CalendarDays className="h-5 w-5 text-muted-foreground ml-2" />
          <Input
            type="date"
            value={date}
            aria-label="Fecha de asistencia en Lima"
            disabled={markingId !== null}
            onChange={(event) => {
              const nextDate = event.target.value;
              if (!nextDate || nextDate === date || saving.current) return;
              attendanceRequest.current++;
              setLoading(true);
              setData([]);
              setError("");
              setNotice("");
              setDate(nextDate);
            }}
            className="border-0 focus-visible:ring-0 shadow-none"
          />
        </div>} />

      {error && (
        <div role="alert" className="rounded-lg border border-[var(--error-text)]/25 bg-[var(--error-surface)] px-4 py-3 text-sm text-[var(--error-text)]">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-[var(--success-foreground)]/25 bg-[var(--success)] px-4 py-3 text-sm text-[var(--success-foreground)]">
          {notice}
        </div>
      )}

      <WorkspaceTabs label="Vistas de asistencia" tabs={[{ id: "daily", label: "Registro diario", content: <>
      <SummaryStrip items={[{ label: "Personal activo", value: data.length }, { label: "Presentes", value: data.filter(item => item.attendance?.status === "PRESENT").length }, { label: "Tardanzas", value: data.filter(item => item.attendance?.status === "LATE").length }, { label: "Sin marcar", value: data.filter(item => !item.attendance).length }]} />
      <div className="workspace-toolbar"><label className="min-w-40 flex-1">Buscar personal<Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre, cargo o departamento" /></label><label>Estado<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">Todos</option><option value="PRESENT">Presentes</option><option value="LATE">Tardanzas</option><option value="ABSENT">Ausentes</option><option value="EXCUSED">Permisos</option><option value="UNMARKED">Sin marcar</option></select></label></div>
      <div className="bg-card border border-border/50 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table data-mobile-records className="w-full text-sm">
            <thead className="bg-muted/50 border-b border-border/50">
              <tr className="text-left">
                <th className="px-6 py-4 font-medium">Trabajador</th>
                <th className="px-6 py-4 font-medium">Cargo y Depto</th>
                <th className="px-6 py-4 font-medium">Estado</th>
                <th className="px-6 py-4 font-medium">Hora de ingreso (Lima)</th>
                <th className="px-6 py-4 font-medium text-right">Acciones Rápidas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
                    Cargando trabajadores...
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    {error ? <Button variant="outline" onClick={() => void loadAttendance()}>Reintentar</Button> : "No hay trabajadores activos."}
                  </td>
                </tr>
              ) : (
                visibleData.map((item) => (
                  <tr key={item.worker.id} className="hover:bg-muted/30 transition-colors">
                    <td data-label="Trabajador" className="px-6 py-3">
                      <p className="font-semibold">{item.worker.name}</p>
                    </td>
                    <td data-label="Cargo y Depto" className="px-6 py-3">
                      <p className="text-muted-foreground">{item.worker.position}</p>
                      <p className="text-xs text-muted-foreground opacity-70">{item.worker.department}</p>
                    </td>
                    <td data-label="Estado" className="px-6 py-3">
                      {getStatusBadge(item.attendance?.status)}
                    </td>
                    <td data-label="Hora de ingreso (Lima)" className="px-6 py-3 font-mono text-muted-foreground">
                      {item.attendance?.checkInTime 
                        ? new Date(item.attendance.checkInTime).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", timeZone: CAMPUS_TIME_ZONE })
                        : "-"}
                    </td>
                    <td data-label="Acciones Rápidas" className="px-6 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-success-foreground hover:text-success-foreground hover:bg-success"
                          title="Marcar Presente"
                          aria-label={`Marcar presente a ${item.worker.name}`}
                          onClick={() => handleMarkAttendance(item.worker.id, "PRESENT")}
                          disabled={markingId !== null || item.attendance?.status === "PRESENT"}
                        >
                          <UserCheck className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-warning-foreground hover:text-warning-foreground hover:bg-warning"
                          title="Marcar Tarde"
                          aria-label={`Marcar tarde a ${item.worker.name}`}
                          onClick={() => handleMarkAttendance(item.worker.id, "LATE")}
                          disabled={markingId !== null || item.attendance?.status === "LATE"}
                        >
                          <Clock className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-[var(--error-text)] hover:text-[var(--error-text)] hover:bg-[var(--error-surface)]"
                          title="Marcar Ausente"
                          aria-label={`Marcar ausente a ${item.worker.name}`}
                          onClick={() => handleMarkAttendance(item.worker.id, "ABSENT")}
                          disabled={markingId !== null || item.attendance?.status === "ABSENT"}
                        >
                          <UserX className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-primary hover:text-primary hover:bg-primary/10"
                          title="Permiso / Justificado"
                          aria-label={`Marcar permiso a ${item.worker.name}`}
                          onClick={() => handleMarkAttendance(item.worker.id, "EXCUSED")}
                          disabled={markingId !== null || item.attendance?.status === "EXCUSED"}
                        >
                          <Briefcase className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div></> }, { id: "monthly", label: "Resumen mensual", content: <MonthlyAttendance /> }]} />
    </div>
  );
}
