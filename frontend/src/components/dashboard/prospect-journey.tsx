"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { reservationExpired } from "@/components/payments/reservation-deadline";
import { useSessionClock } from "@/lib/class-sessions";
import { useRemoteData } from "@/lib/use-remote-data";
import { formatMoney } from "@/lib/money";

const calendar = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short" });

interface Journey {
  enrollment?: {
    id: string;
    status: string;
    deletedAt?: string | null;
    enrolledAt?: string;
    firstClassroomAccessAt?: string | null;
    reservationExpiresAt?: string | null;
    payment?: {
      id: string;
      amount: string;
      status: "PENDING" | "COMPLETED" | "REJECTED";
      installmentNumber: number;
      totalInstallments: number;
      needsReview: boolean;
      hasVoucher: boolean;
    } | null;
  } | null;
}

export function ProspectJourney({ prospectId, welcomeHref }: { prospectId: string; welcomeHref?: string }) {
  const { data, loading, error, reload } = useRemoteData<Journey>(`/prospects/${encodeURIComponent(prospectId)}`);
  const now = useSessionClock();
  const enrollment = data?.enrollment;
  if (loading && !data) return <p role="status" className="text-sm text-muted-foreground">Consultando seguimiento…</p>;
  if (error) return <div className="rounded-xl border p-3 text-sm"><p role="alert">{error}</p><Button size="sm" variant="outline" onClick={reload}>Reintentar seguimiento</Button></div>;
  if (!enrollment || enrollment.deletedAt) return null;

  const payment = enrollment.payment;
  const active = ["ACTIVE", "COMPLETED"].includes(enrollment.status);
  const expired = enrollment.status === "PENDING_PAYMENT" && reservationExpired(enrollment.reservationExpiresAt, now);
  const paymentState = payment?.needsReview ? "Cobro en revisión"
    : payment?.status === "COMPLETED" ? "Pago aprobado"
    : payment?.status === "REJECTED" ? "Pago rechazado"
    : payment?.hasVoucher ? "Comprobante por validar" : "Pendiente de pago";
  const paymentLink = payment ? `/dashboard/payments?${new URLSearchParams({
    search: payment.id,
    view: payment.needsReview ? "culqi-review" : payment.status === "PENDING" ? "pending" : "history",
  })}` : null;
  const enrollmentLink = `/dashboard/rrhh/enrollments?enrollment=${encodeURIComponent(enrollment.id)}`;

  return (
    <section aria-label="Seguimiento de matrícula" className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">Seguimiento de matrícula</h3>
      <dl className="space-y-2 text-sm">
        <div className="border-b pb-2">
          <dt className="text-muted-foreground">Reserva</dt>
          <dd className="font-medium">{expired ? "Reserva vencida" : enrollment.status === "PENDING_PAYMENT" ? "Vacante reservada" : active ? "Matrícula confirmada" : "Consultar matrícula"}</dd>
          {enrollment.status === "PENDING_PAYMENT" && enrollment.reservationExpiresAt && <dd className="text-muted-foreground">{expired ? "Venció" : "Vence"} el {calendar.format(new Date(enrollment.reservationExpiresAt))}</dd>}
        </div>
        {payment && <div className="border-b pb-2">
          <dt className="text-muted-foreground">Pago</dt>
          <dd className="font-medium">{paymentState} · S/ {formatMoney(payment.amount)}</dd>
          <dd className="text-muted-foreground">{payment.totalInstallments > 1 ? `Cuota ${payment.installmentNumber} de ${payment.totalInstallments}` : "Pago único"}</dd>
        </div>}
        <div>
          <dt className="text-muted-foreground">Primer acceso al aula</dt>
          <dd className="font-medium">{enrollment.firstClassroomAccessAt ? calendar.format(new Date(enrollment.firstClassroomAccessAt)) : active ? "Sin acceso registrado" : "Pendiente de activación"}</dd>
        </div>
      </dl>
      {paymentLink && payment && (payment.needsReview || (payment.status === "PENDING" && payment.hasVoucher && !expired))
        ? <Button asChild size="sm"><Link href={paymentLink}>{payment.needsReview ? "Revisar cobro" : "Revisar comprobante"}</Link></Button>
        : active && !enrollment.firstClassroomAccessAt && welcomeHref
          ? <Button asChild size="sm"><a href={welcomeHref} target={welcomeHref.startsWith("https:") ? "_blank" : undefined} rel="noreferrer">Preparar bienvenida</a></Button>
          : <Button asChild size="sm" variant="outline"><Link href={enrollmentLink}>Abrir matrícula</Link></Button>}
    </section>
  );
}
