"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { TablePagination } from "@/components/dashboard/table-pagination";
import { Button } from "@/components/ui/button";
import { getSocialSourceLabel } from "@/lib/course-campaign";
import { formatMoney } from "@/lib/money";
import { useRemoteData } from "@/lib/use-remote-data";

const queues = {
  reservations: "Reservas por vencer",
  vouchers: "Comprobantes por validar",
  "expired-vouchers": "Pagos por resolver",
  contacts: "Prospectos por contactar",
};

type Queue = keyof typeof queues;
interface Task {
  id: string;
  name: string;
  cohort?: { name: string; course: { name: string } } | null;
  assignedTo?: { firstName: string; lastName: string } | null;
  source?: string | null;
  at?: string;
  expiresAt?: string | null;
  amount?: string;
  followUp?: boolean;
  prospectId?: string;
  enrollmentId?: string;
  paymentId?: string;
}

interface QueueResponse {
  data: Task[];
  kind: Queue;
  counts: Record<Queue, number>;
  canReviewPayments: boolean;
  pagination: { page: number; total: number; totalPages: number };
}

const date = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short" });
const pageSize = 12;

export default function AdmissionsPage() {
  const [queue, setQueue] = useState<Queue>("reservations");
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useRemoteData<QueueResponse>(`/prospects/admissions-queue?kind=${queue}&page=${page}&limit=${pageSize}`);
  const current = data?.kind === queue && data.pagination?.page === page ? data : null;
  const lastPage = Math.max(1, data?.pagination?.totalPages ?? 1);
  const categories: Queue[] = data?.canReviewPayments ? ["reservations", "vouchers", "expired-vouchers", "contacts"] : ["reservations", "contacts"];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Bandeja de Admisión"
        description="Atiende reservas próximas a vencer, comprobantes pendientes y seguimientos comerciales."
        actions={<Button variant="outline" size="sm" onClick={reload} disabled={loading}><RefreshCw className="size-4" aria-hidden="true" /> Actualizar</Button>}
      />
      <div aria-label="Seleccionar pendientes" role="group" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {categories.map((key) => (
          <Button key={key} type="button" variant={queue === key ? "default" : "outline"} aria-pressed={queue === key}
            className="h-auto min-h-11 justify-between whitespace-normal text-left"
            onClick={() => { setQueue(key); setPage(1); }}>
            {queues[key]} <span className="tabular-nums">{data?.counts?.[key] ?? "—"}</span>
          </Button>
        ))}
      </div>
      <section aria-label={queues[queue]} className="overflow-hidden rounded-xl border bg-card">
        {error ? (
          <div className="space-y-3 p-5"><p role="alert" className="text-sm">{error}</p><Button variant="outline" onClick={reload}>Reintentar</Button></div>
        ) : loading || !current ? <p role="status" className="p-5 text-sm text-muted-foreground">Cargando pendientes…</p> : !current.data.length ? (
          <div className="space-y-3 p-5">
            <p className="text-sm text-muted-foreground">Esta lista está al día.</p>
            {page > lastPage && <Button variant="outline" size="sm" onClick={() => setPage(lastPage)}>Volver a la última página</Button>}
          </div>
        ) : <>
          <ul className="divide-y">
            {current.data.map(task => {
              const prospectLink = task.prospectId && `/dashboard/prospects?prospect=${encodeURIComponent(task.prospectId)}`;
              const action = task.paymentId
                ? { label: "Revisar comprobante", href: `/dashboard/payments?view=${queue === "expired-vouchers" ? queue : "pending"}&search=${encodeURIComponent(task.paymentId)}` }
                : prospectLink ? { label: queue === "contacts" ? "Abrir para contactar" : "Revisar reserva", href: prospectLink }
                : { label: "Abrir matrícula", href: `/dashboard/rrhh/enrollments?enrollment=${encodeURIComponent(task.enrollmentId ?? "")}` };
              return (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <div className="min-w-0 space-y-1">
                    <h2 className="break-words !text-base font-semibold">{task.name}</h2>
                    <p className="break-words text-sm text-muted-foreground">{task.cohort?.course.name || "Consulta general"}{task.cohort && ` · ${task.cohort.name}`}</p>
                    <p className="text-xs text-muted-foreground">
                      {task.assignedTo ? `${task.assignedTo.firstName} ${task.assignedTo.lastName}` : "Sin responsable"}
                      {task.source && ` · ${getSocialSourceLabel(task.source) ?? (task.source.startsWith("CHECKOUT_") ? "Compra web" : task.source === "MANUAL" ? "Registro manual" : "Sitio web")}`}
                    </p>
                    {queue === "reservations" && task.expiresAt && <p className="text-sm font-medium text-[var(--warning-foreground)]">Vence el {date.format(new Date(task.expiresAt))}</p>}
                    {queue === "expired-vouchers" && task.expiresAt && <p className="text-sm font-medium text-[var(--warning-foreground)]">Reserva vencida el {date.format(new Date(task.expiresAt))}</p>}
                    {task.amount != null && <p className="text-sm font-medium">S/ {formatMoney(task.amount)}</p>}
                    {queue === "contacts" && task.at && <p className="text-sm text-muted-foreground">{task.followUp ? "Seguimiento vencido" : "Solicitud recibida"} · {date.format(new Date(task.at))}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {task.paymentId && prospectLink && <Button asChild variant="ghost" size="sm"><Link href={prospectLink}>Ver seguimiento</Link></Button>}
                    <Button asChild size="sm"><Link href={action.href}>{action.label}<ArrowUpRight className="size-4" aria-hidden="true" /></Link></Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <TablePagination page={page} pageSize={pageSize} total={current.pagination.total} onPageChange={setPage} />
        </>}
      </section>
    </div>
  );
}
