"use client";

import Image from "next/image";
import { CheckCircle2, ExternalLink, FileImage, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ApiError, fetchApi, getErrorMessage, resolveFileUrl } from "@/lib/api";
import { useSessionClock } from "@/lib/class-sessions";
import { isCulqiWallet } from "@/lib/culqi-wallets";
import { formatMoney } from "@/lib/money";
import { voucherOutcomeLabels, type VoucherOutcome } from "@/lib/notification-links";
import type { Payment } from "@/types/domain";
import { reservationExpired } from "./reservation-deadline";
import { VoucherPdfPreview } from "./voucher-pdf-preview";

type VoucherSource = { payment: Payment } | { paymentId: string; notification?: boolean; installment?: number };

export function approveManualPayment(payment: Payment) {
  return fetchApi(`/payments/${payment.id}/approve`, {
    method: "PATCH",
    body: JSON.stringify({ approvalVersion: payment.approvalVersion }),
  });
}

export function VoucherReviewDialog({ source, expiredReview: queuedExpiredReview, onClose, onReviewed }: {
  source: VoucherSource;
  expiredReview: boolean;
  onClose: () => void;
  onReviewed: (paymentId: string, updated: boolean) => void;
}) {
  const { user } = useAuth();
  const canUpdate = Boolean(user?.roles.includes("ADMIN") || user?.permissions?.includes("payments:update"));
  const [loadedPayment, setLoadedPayment] = useState<Payment | null>(null);
  const [outcome, setOutcome] = useState<VoucherOutcome | null>(null);
  const [linkedExpiredReview, setLinkedExpiredReview] = useState(false);
  const payment = "payment" in source ? source.payment : loadedPayment;
  const paymentId = "paymentId" in source ? source.paymentId : null;
  const fromNotification = "paymentId" in source && Boolean(source.notification);
  const installment = "paymentId" in source ? source.installment : undefined;
  const expiredReview = fromNotification ? linkedExpiredReview : queuedExpiredReview;
  const [loadError, setLoadError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const now = useSessionClock();

  useEffect(() => {
    if (!paymentId) return;
    const controller = new AbortController();
    const list = queuedExpiredReview ? "expired-vouchers" : "pending";
    const params = new URLSearchParams({ search: paymentId, limit: "1" });

    async function loadVoucher(id: string) {
      try {
        if (fromNotification) {
          const query = installment === undefined ? "" : `?installment=${encodeURIComponent(installment)}`;
          const result = await fetchApi(`/payments/${encodeURIComponent(id)}/voucher-review${query}`, { signal: controller.signal }) as { outcome: VoucherOutcome; expiredReview: boolean; payment: Payment | null };
          if (controller.signal.aborted) return;
          setOutcome(result.outcome);
          setLoadedPayment(result.payment);
          setLinkedExpiredReview(result.expiredReview);
          return;
        }
        const result = await fetchApi(`/payments/${list}?${params}`, { signal: controller.signal }) as { data: Payment[] };
        if (controller.signal.aborted) return;
        const match = result.data.find(item => item.id === id && item.voucherUrl);
        if (match) setLoadedPayment(match);
        else setLoadError("Este comprobante ya no está disponible en esta lista. Actualiza la bandeja para ver su estado.");
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(getErrorMessage(error, "No se pudo abrir el comprobante."));
      }
    }

    void loadVoucher(paymentId);
    return () => controller.abort();
  }, [fromNotification, installment, paymentId, queuedExpiredReview, retryCount]);

  const url = resolveFileUrl(payment?.voucherUrl);
  const isPdf = /\.pdf($|[?#])/i.test(payment?.voucherUrl || url);
  const isManual = Boolean(payment && !payment.chargeAttemptKey && !payment.culqiOrderId && !payment.culqiChargeId
    && payment.method !== "TARJETA" && !isCulqiWallet(payment.method));

  async function submit(decision: "ACTIVATE" | "CLOSE") {
    if (!payment?.approvalVersion || !canUpdate || saving) return;
    setSaving(true);
    try {
      if (expiredReview) {
        await fetchApi(`/payments/${payment.id}/expired-voucher`, {
          method: "PATCH",
          body: JSON.stringify({ approvalVersion: payment.approvalVersion, decision, note: note.trim() }),
        });
      } else {
        await approveManualPayment(payment);
      }
      toast.success(decision === "CLOSE" ? "Revisión cerrada y registrada" : expiredReview ? "Pago aprobado y matrícula activada" : "Pago aprobado correctamente");
      onReviewed(payment.id, true);
      if (fromNotification) refreshOutcome();
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo registrar el resultado de la revisión."));
      if (error instanceof ApiError && error.status === 409) {
        onReviewed(payment.id, false);
        if (fromNotification) refreshOutcome();
      }
    } finally {
      setSaving(false);
    }
  }

  function refreshOutcome() {
    setNote("");
    setImageError(false);
    setOutcome(null);
    setLoadedPayment(null);
    setLoadError("");
    setRetryCount(count => count + 1);
  }

  const close = () => { if (!saving) onClose(); };
  const canReview = canUpdate && payment?.status === "PENDING" && isManual && (!fromNotification || outcome === "PENDING");
  const canSubmit = Boolean(payment?.approvalVersion) && !saving;
  const canApproveCurrent = payment && (Boolean(payment.paidInstallments) || !reservationExpired(payment.enrollment?.reservationExpiresAt, now));
  const outcomeMessage = outcome === "APPROVED" ? "Este pago ya fue aprobado."
    : outcome === "REJECTED" ? payment?.rejectionReason || "La revisión de este pago ya se cerró."
    : outcome === "UNAVAILABLE" ? "Consulta la operación en Control de pagos para ver los movimientos disponibles."
    : null;

  return (
    <Modal title="Revisión del comprobante de pago" onClose={close} initialFocus={closeButton} dismissOnOutside>
      <div className="relative w-full max-w-2xl space-y-4 rounded-2xl border border-border bg-card p-4 shadow-2xl sm:p-6">
        <Button ref={closeButton} variant="ghost" size="icon" className="absolute right-3 top-3" onClick={close} disabled={saving} aria-label="Cerrar comprobante">
          <X className="size-5" aria-hidden="true" />
        </Button>
        <div className="border-b border-border pb-3 pr-11">
          <h2 className="flex items-center gap-2 text-lg font-bold"><FileImage className="size-5 shrink-0 text-primary" aria-hidden="true" /> Comprobante de pago</h2>
          {payment && <>
            <p className="mt-1 break-words text-sm text-muted-foreground">{payment.enrollment?.user?.firstName} {payment.enrollment?.user?.lastName} {payment.enrollment?.user?.email && `· ${payment.enrollment.user.email}`}</p>
            <p className="text-sm text-muted-foreground">{payment.enrollment?.cohort?.course?.name} · {payment.method} · <strong className="tabular-nums text-foreground">S/ {formatMoney(payment.amount)}</strong></p>
          </>}
        </div>
        {outcomeMessage && outcome && <div role="status" className="space-y-1 rounded-xl border border-border bg-muted/30 p-3 text-sm">
          <p className="font-semibold">{voucherOutcomeLabels[outcome]}{installment !== undefined && ` · Cuota ${installment}`}</p>
          <p className="break-words text-muted-foreground">{outcomeMessage}</p>
        </div>}
        {loadError ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm">{loadError}</p>
            <Button variant="outline" size="sm" onClick={refreshOutcome}>Reintentar</Button>
          </div>
        ) : !payment && !outcome ? (
          <p role="status" className="flex items-center gap-2 py-4 text-sm"><Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Abriendo comprobante…</p>
        ) : payment?.voucherUrl && outcome !== "UNAVAILABLE" ? (
          <>
            <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted sm:min-h-56">
              {!url || imageError ? (
                <p role="status" className="p-4 text-center text-sm">No se pudo mostrar el comprobante. {url && "Puedes abrirlo en otra pestaña."}</p>
              ) : isPdf ? (
                <VoucherPdfPreview reference={payment.voucherUrl} />
              ) : (
                <Image unoptimized width={800} height={600} src={url} alt="Comprobante de pago" className="max-h-[48dvh] w-auto max-w-full object-contain" onError={() => setImageError(true)} />
              )}
            </div>
            {expiredReview && <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-sm">
              <p className="font-semibold">Reserva vencida · {payment.availableSeats ?? 0} cupos disponibles</p>
              {canReview && <>
                <label htmlFor="expired-review-note" className="block font-medium">Resultado de la revisión</label>
                <textarea id="expired-review-note" rows={3} minLength={5} maxLength={500} value={note} disabled={saving} onChange={event => setNote(event.target.value)} className="w-full rounded-lg border border-input bg-background p-2 text-base" />
                <p className="text-xs text-muted-foreground">Confirma el abono antes de activar. Si el caso se atendió por otra vía, registra el resultado antes de cerrarlo.</p>
              </>}
            </div>}
          </>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {url && outcome !== "UNAVAILABLE" && <Button asChild variant="ghost" size="sm" className="mr-auto gap-1.5 whitespace-normal text-left">
            <a href={url} target="_blank" rel="noreferrer"><ExternalLink className="size-4 shrink-0" aria-hidden="true" /> Abrir archivo original</a>
          </Button>}
          <Button variant="outline" size="sm" onClick={close} disabled={saving}>Cerrar</Button>
          {canReview && (expiredReview ? <>
            <Button size="sm" variant="outline" disabled={!canSubmit || note.trim().length < 5} onClick={() => void submit("CLOSE")}>Cerrar sin activar</Button>
            <Button size="sm" disabled={!canSubmit || note.trim().length < 5 || !payment?.availableSeats} onClick={() => void submit("ACTIVATE")}>Aprobar y activar</Button>
          </> : (
            <Button size="sm" className="gap-1.5" disabled={!canSubmit || !canApproveCurrent} onClick={() => void submit("ACTIVATE")}>
              {saving ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />} Aprobar y validar pago
            </Button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
