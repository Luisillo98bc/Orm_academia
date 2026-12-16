"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { QueryState } from "@/components/dashboard/query-state";
import { TablePagination } from "@/components/dashboard/table-pagination";
import { VoucherReviewDialog } from "@/components/payments/voucher-review-dialog";
import { Button } from "@/components/ui/button";
import { getSocialSourceLabel } from "@/lib/course-campaign";
import { notifyDataChanged } from "@/lib/live-sync";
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
  unassignedNew?: boolean;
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
  const [voucherId, setVoucherId] = useState<string | null>(null);
  const [linkedVoucher, setLinkedVoucher] = useState<{ id: string; installment?: number } | null>(null);
  const router = useRouter();
  const { data, loading, error, reload } = useRemoteData<QueueResponse>(`/prospects/admissions-queue?kind=${queue}&page=${page}&limit=${pageSize}`);
  const current = data?.kind === queue && data.pagination?.page === page ? data : null;
  const lastPage = Math.max(1, data?.pagination?.totalPages ?? 1);
  const categories: Queue[] = data?.canReviewPayments ? ["reservations", "vouchers", "expired-vouchers", "contacts"] : ["reservations", "contacts"];

  return (
    <div className="space-y-5">
      <QueryState onChange={params => {
        const id = params.get("voucher");
        const installment = Number(params.get("installment"));
        const valid = id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
        setLinkedVoucher(valid ? { id, installment: Number.isSafeInteger(installment) && installment > 0 ? installment : undefined } : null);
      }} />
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
              const paymentId = task.paymentId;
              const action = prospectLink
                ? { label: queue === "contacts" ? "Abrir para contactar" : "Revisar reserva", href: prospectLink }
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
                    {queue === "contacts" && task.at && (
                      <p className={`text-sm ${task.followUp ? "font-semibold text-[var(--error-text)]" : task.unassignedNew ? "font-semibold text-[var(--warning-foreground)]" : "text-muted-foreground"}`}>
                        {task.followUp ? "Seguimiento vencido" : task.unassignedNew ? "Consulta nueva sin responsable" : "Solicitud recibida"} · {date.format(new Date(task.at))}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {paymentId && prospectLink && <Button asChild variant="ghost" size="sm"><Link href={prospectLink}>Ver seguimiento</Link></Button>}
                    {paymentId ? (
                      <Button type="button" size="sm" onClick={() => setVoucherId(paymentId)} aria-haspopup="dialog">Revisar comprobante</Button>
                    ) : (
                      <Button asChild size="sm"><Link href={action.href}>{action.label}<ArrowUpRight className="size-4" aria-hidden="true" /></Link></Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <TablePagination page={page} pageSize={pageSize} total={current.pagination.total} onPageChange={setPage} />
        </>}
      </section>
      {linkedVoucher && <VoucherReviewDialog
        key={`${linkedVoucher.id}:${linkedVoucher.installment ?? "legacy"}`}
        source={{ paymentId: linkedVoucher.id, notification: true, installment: linkedVoucher.installment }}
        expiredReview={false}
        onClose={() => {
          setLinkedVoucher(null);
          router.replace("/dashboard/admissions", { scroll: false });
        }}
        onReviewed={(paymentId, updated) => {
          if (!updated) notifyDataChanged(`/payments/${paymentId}`);
        }}
      />}
      {!linkedVoucher && voucherId && <VoucherReviewDialog
        key={voucherId}
        source={{ paymentId: voucherId }}
        expiredReview={queue === "expired-vouchers"}
        onClose={() => setVoucherId(null)}
        onReviewed={(paymentId, updated) => {
          setVoucherId(null);
          if (!updated) notifyDataChanged(`/payments/${paymentId}`);
        }}
      />}
    </div>
  );
}
