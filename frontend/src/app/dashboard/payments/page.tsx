"use client";

import { StatusBadge } from "@/components/ui/status-badge";

import { downloadWorkbook } from "@/lib/export-utils";

import { QueryState } from "@/components/dashboard/query-state";
import { useAuth } from "@/components/auth-provider";
import { useDashboardPosition, useWorkspacePreferences } from "@/lib/dashboard-position";
import Link from "next/link";

import type { Payment } from "@/types/domain";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ApiError, fetchApi, getErrorMessage, resolveFileUrl } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, FileImage, ExternalLink, X, ZoomIn, XCircle, Phone, Download, CalendarDays } from "lucide-react";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { CULQI_WALLET_LABELS, isCulqiWallet } from "@/lib/culqi-wallets";
import { DataTable, DataTableColumn, DataTableFilter } from "@/components/ui/data-table";
import Image from "next/image";
import { PageHeader } from "@/components/dashboard/page-header";
import { toast } from "sonner";
import { SummaryStrip } from "@/components/dashboard/workspace-tabs";
import { Modal } from "@/components/ui/modal";

function getVoucherUrl(rawUrl?: string | null): string {
  return resolveFileUrl(rawUrl);
}

function paymentInstallmentTotal(payment: Payment) {
  return Math.max(1, Number(payment.totalInstallments ?? payment.enrollment?.cohort?.installments ?? 1));
}

function hasExpiredReservation(payment: Payment, now: number) {
  const expiresAt = payment.enrollment?.reservationExpiresAt;
  return !payment.paidInstallments && !!expiresAt && new Date(expiresAt).getTime() <= now;
}

function needsExpiredVoucherReview(payment: Payment, now: number) {
  return payment.status === "PENDING" && Boolean(payment.voucherUrl)
    && ["YAPE", "PLIN", "EFECTIVO"].includes(payment.method)
    && !payment.culqiOrderId && !payment.culqiChargeId && !payment.chargeAttemptKey && !payment.culqiReviewRequiredAt
    && payment.enrollment?.status === "PENDING_PAYMENT" && hasExpiredReservation(payment, now);
}

type PaymentView = "pending" | "due" | "history" | "culqi-review" | "expired-vouchers";

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [previewVoucher, setPreviewVoucher] = useState<{ payment: Payment; url: string } | null>(null);
  const [voucherImageError, setVoucherImageError] = useState(false);
  const [rejectionPaymentId, setRejectionPaymentId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [reviewPayment, setReviewPayment] = useState<Payment | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [expiredReviewNote, setExpiredReviewNote] = useState("");
  const { user } = useAuth();
  const canResolvePayment = Boolean(user?.roles.includes("ADMIN") || user?.permissions?.includes("payments:update"));
  const workspace = useWorkspacePreferences(`academy:payments:${user?.id}`, { page: 1, viewMode: "pending" as PaymentView, search: "", method: "" });
  const { page, viewMode, search, method } = workspace.values;
  const [enrollmentList, setEnrollmentList] = useState<string | null>(null);
  const setPage = (page: number) => workspace.update({ page });
  const history = viewMode !== "pending";
  const collectingInstallments = viewMode === "due";
  const reviewingCulqi = viewMode === "culqi-review";
  const reviewingExpired = viewMode === "expired-vouchers";
  const vouchersToReview = payments.filter(payment => payment.status === "PENDING" && payment.voucherUrl && !isCulqiWallet(payment.method)).length;
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const paymentRequest = useRef(0);
  const pageSize = 20;
  useDashboardPosition(workspace.key, workspace.ready && !loading && !error);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !processingId) {
        if (rejectionPaymentId) {
          setRejectionPaymentId(null);
        } else if (previewVoucher) {
          setPreviewVoucher(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewVoucher, rejectionPaymentId, processingId]);

  const loadPayments = async () => {
    if (!workspace.ready) return;
    const request = ++paymentRequest.current;
    setLoading(true);
    setError("");
    setNow(Date.now());
    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
        ...(search ? { search } : {}),
        ...(method && method !== "__all__" ? { method } : {}),
      });
      const response = await fetchApi(`/payments/${viewMode}?${query}`);
      if (request !== paymentRequest.current) return;
      setPayments(response?.data || []);
      setTotal(response?.pagination?.total || 0);
    } catch (err) {
      if (request === paymentRequest.current) setError(err instanceof Error ? err.message : "No se pudieron cargar los pagos");
    } finally {
      if (request === paymentRequest.current) setLoading(false);
    }
  };

  const loadPaymentsEffect = useEffectEvent(loadPayments);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void loadPaymentsEffect(); };
    window.addEventListener('academy:data-changed', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('academy:data-changed', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadPaymentsEffect();
    }, 250);
    return () => window.clearTimeout(timeoutId);
  }, [workspace.ready, page, viewMode, search, method]);

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reviewPayment || reviewNote.trim().length < 5 || processingId) return;
    setProcessingId(reviewPayment.id);
    try {
      await fetchApi("/payments/" + reviewPayment.id + "/culqi-review", {
        method: "PATCH", body: JSON.stringify({ resolution: reviewNote.trim() }),
      });
      toast.success("Resolución registrada");
      setReviewPayment(null);
      await loadPayments();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, "No se pudo registrar la resolución."));
    } finally {
      setProcessingId(null);
    }
  };

  const handleApprove = async (payment: Payment) => {
    setProcessingId(payment.id);
    try {
      await fetchApi(`/payments/${payment.id}/approve`, {
        method: "PATCH",
        body: JSON.stringify({ approvalVersion: payment.approvalVersion }),
      });
      setPreviewVoucher(null);
      await loadPayments();
      toast.success("Pago aprobado correctamente");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setPreviewVoucher(null);
        await loadPayments();
      }
      toast.error(getErrorMessage(error, "Error al aprobar pago"));
    } finally {
      setProcessingId(null);
    }
  };

  const resolveExpiredPayment = async (payment: Payment, decision: "ACTIVATE" | "CLOSE") => {
    if (!canResolvePayment || !payment.approvalVersion || expiredReviewNote.trim().length < 5 || processingId) return;
    setProcessingId(payment.id);
    try {
      await fetchApi(`/payments/${payment.id}/expired-voucher`, {
        method: "PATCH",
        body: JSON.stringify({ approvalVersion: payment.approvalVersion, decision, note: expiredReviewNote.trim() }),
      });
      setPreviewVoucher(null);
      setExpiredReviewNote("");
      if (search === payment.id) {
        workspace.update({ search: "", page: 1 });
      } else {
        await loadPayments();
      }
      toast.success(decision === "ACTIVATE" ? "Pago aprobado y matrícula activada" : "Revisión cerrada y registrada");
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 409) {
        setPreviewVoucher(null);
        await loadPayments();
      }
      toast.error(getErrorMessage(error, "No se pudo registrar el resultado de la revisión."));
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (paymentId: string) => {
    setRejectionPaymentId(paymentId);
    setRejectionReason("");
  };

  const submitRejection = async () => {
    if (!rejectionPaymentId || rejectionReason.trim().length < 5) return;
    const paymentId = rejectionPaymentId;
    setProcessingId(paymentId);
    try {
      await fetchApi(`/payments/${paymentId}/reject`, { method: "PATCH", body: JSON.stringify({ reason: rejectionReason.trim() }) });
      setPreviewVoucher(null);
      setRejectionPaymentId(null);
      setRejectionReason("");
      await loadPayments();
      toast.success("Pago rechazado y motivo registrado");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo rechazar el pago");
    } finally {
      setProcessingId(null);
    }
  };

  const columns: DataTableColumn<Payment>[] = [
    { key: "createdAt", header: "Registro", render: payment => <div className="whitespace-nowrap text-xs tabular-nums"><p>{payment.createdAt ? new Date(payment.createdAt).toLocaleDateString("es-PE") : "Sin fecha"}</p>{payment.status === "PENDING" && payment.createdAt && <p className="mt-1 text-muted-foreground">Hace {Math.max(0, Math.floor((Date.now() - new Date(payment.createdAt).getTime()) / 86400000))} días</p>}</div> },
    {
      key: "student",
      header: "Estudiante / Contacto",
      render: (payment) => {
        const student = payment.enrollment?.user;
        const cleanPhone = (student?.phone || "").replace(/\D/g, "");
        const whatsappPhone = cleanPhone
          ? cleanPhone.startsWith("51") && cleanPhone.length >= 11
            ? cleanPhone
            : `51${cleanPhone}`
          : "";
        const opCode = payment.operationNumber || `ORD-${payment.id.slice(0, 8).toUpperCase()}`;
        const courseTitle = payment.enrollment?.cohort?.course?.name || payment.enrollment?.cohort?.name || "el programa";
        const msg = encodeURIComponent(
          `Hola ${student?.firstName || ""}, te escribimos del área de Admisión de VALECODE respecto a tu solicitud de matrícula (${opCode}) para "${courseTitle}" por S/ ${formatMoney(payment.amount)}. ¿Cómo podemos ayudarte a completar tu inscripción?`
        );

        return (
          <div className="min-w-0 space-y-1">
            <p className="font-medium [overflow-wrap:anywhere] text-foreground">
              {student?.firstName} {student?.lastName}
            </p>
            <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">{student?.email}</p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {student?.phone ? (
                <a
                  href={`https://wa.me/${whatsappPhone}?text=${msg}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground hover:bg-accent/75 transition-colors"
                  title="Escribir por WhatsApp al alumno"
                >
                  <WhatsAppLogo className="size-4" />
                  {student.phone}
                </a>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Phone className="h-3 w-3" /> Sin teléfono
                </span>
              )}
              {student?.dni && (
                <span className="text-[11px] text-muted-foreground font-mono">DNI: {student.dni}</span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: "course",
      header: "Curso / Operación",
      render: (payment) => {
        const totalInstallments = paymentInstallmentTotal(payment);
        const installmentNumber = Math.max(1, Number(payment.installmentNumber ?? 1));
        const paidCount =
          payment.status === "COMPLETED"
            ? Math.max(1, Number(payment.paidInstallments ?? 1), installmentNumber)
            : Number(payment.paidInstallments ?? 0);

        return (
          <div className="min-w-0 space-y-1">
            <p className="font-medium text-sm [overflow-wrap:anywhere] text-foreground">
              {payment.enrollment?.cohort?.course?.name || "Programa académico"}
            </p>
            <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">{payment.enrollment?.cohort?.name}</p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-mono text-primary">
                {payment.operationNumber || `ORD-${payment.id.slice(0, 8).toUpperCase()}`}
              </span>
              {totalInstallments > 1 ? (
                <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-primary">
                  Mensualidad {installmentNumber} de {totalInstallments}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  Pago único
                </span>
              )}
              {totalInstallments > 1 && paidCount > 0 && (
                <span className="text-[10px] font-semibold text-success-foreground">
                  ({paidCount}/{totalInstallments} pagadas)
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: "amount",
      header: "Monto",
      render: (payment) => (
        <span className="whitespace-nowrap font-mono font-bold tabular-nums text-primary text-sm">
          S/ {formatMoney(payment.amount)}
        </span>
      ),
      className: "text-right",
    },
    {
      key: "method",
      header: "Método",
      render: (payment) => (
        <span className="bg-primary/10 text-primary border border-primary/20 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
          {isCulqiWallet(payment.method) ? CULQI_WALLET_LABELS[payment.method] : payment.method}
        </span>
      ),
    },
    {
      key: "voucher",
      header: "Comprobante",
      render: (payment) => {
        const fullUrl = getVoucherUrl(payment.voucherUrl);

        return payment.voucherUrl ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setVoucherImageError(false);
              setExpiredReviewNote("");
              setPreviewVoucher({ payment, url: fullUrl });
            }}
            className="h-8 text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/10 rounded-lg"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span>Ver Comprobante</span>
          </Button>
        ) : (
          <span className="text-xs text-warning-foreground font-semibold italic">Sin voucher</span>
        );
      },
    },
    {
      key: "issue",
      header: "Situación",
      render: (payment) => {
        if (payment.culqiReviewRequiredAt) {
          return <div className="space-y-1 text-xs">
            <StatusBadge tone={payment.culqiReviewResolvedAt ? "info" : "warning"}>{payment.culqiReviewResolvedAt ? "Revisión de Culqi atendida" : "Culqi requiere revisión"}</StatusBadge>
            <p>{payment.culqiReviewResolution || payment.rejectionReason}</p>
            <p className="break-all text-muted-foreground">{payment.culqiChargeId || payment.culqiOrderId}</p>
          </div>;
        }
        if (payment.status === 'COMPLETED') {
          const totalInst = paymentInstallmentTotal(payment);
          const currInst = Math.max(1, Number(payment.installmentNumber ?? 1));
          const paidCount = Math.max(1, Number(payment.paidInstallments ?? 1), currInst);
          const owesNext = totalInst > 1 && paidCount < totalInst;

          return (
            <div className="space-y-1">
              <StatusBadge tone="success">
                Aprobado {payment.validatedAt ? new Date(payment.validatedAt).toLocaleDateString('es-PE') : ''}
              </StatusBadge>
              {owesNext && (
                <span className="inline-flex items-center gap-1 rounded-md border border-info-foreground/20 bg-info px-2 py-0.5 text-[11px] font-bold text-info-foreground tabular-nums">
                  <CalendarDays className="h-3 w-3" />
                  Por cobrar: Mes {paidCount + 1}/{totalInst}
                  {payment.nextDueDate
                    ? ` (Vence ${new Date(payment.nextDueDate).toLocaleDateString("es-PE")})`
                    : ""}
                </span>
              )}
            </div>
          );
        }
        if (payment.status === 'REJECTED') return <StatusBadge tone="error" className="whitespace-normal">Rechazado{payment.rejectionReason ? `: ${payment.rejectionReason}` : ''}</StatusBadge>;
        const expired = hasExpiredReservation(payment, now);
        if (payment.chargeAttemptKey) return <StatusBadge tone="warning" className="whitespace-normal">Cobro por conciliar. Comprueba Culqi antes de modificar.</StatusBadge>;
        if (expired) return <StatusBadge tone="error" className="whitespace-normal">Reserva vencida. Revisar disponibilidad antes de aprobar.</StatusBadge>;
        return <StatusBadge tone="warning">Pendiente de revisión</StatusBadge>;
      },
    },
    {
      key: "actions",
      header: "",
      render: (payment) => {
        if (payment.culqiReviewRequiredAt && !payment.culqiReviewResolvedAt) {
          return <Button variant="outline" size="sm" onClick={() => {
            setReviewNote("");
            setReviewPayment(payment);
          }}>Registrar resolución</Button>;
        }
        if (payment.status === "PENDING" && isCulqiWallet(payment.method)) {
          return <span className="text-xs text-muted-foreground">Confirmación de Culqi</span>;
        }
        if (payment.status === "COMPLETED") {
          const totalInst = paymentInstallmentTotal(payment);
          const currInst = Math.max(1, Number(payment.installmentNumber ?? 1));
          const paidCount = Math.max(1, Number(payment.paidInstallments ?? 1), currInst);
          if (totalInst > 1 && paidCount < totalInst) {
            const student = payment.enrollment?.user;
            const cleanPhone = (student?.phone || "").replace(/\D/g, "");
            const whatsappPhone = cleanPhone
              ? cleanPhone.startsWith("51") && cleanPhone.length >= 11
                ? cleanPhone
                : `51${cleanPhone}`
              : "";
            const courseTitle =
              payment.enrollment?.cohort?.course?.name ||
              payment.enrollment?.cohort?.name ||
              "tu programa";
            const dueText = payment.nextDueDate
              ? ` con vencimiento el ${new Date(payment.nextDueDate).toLocaleDateString("es-PE")}`
              : "";
            const reminderMsg = encodeURIComponent(
              `Hola ${student?.firstName || ""}, te saludamos de VALECODE para recordarte que tu Mensualidad ${paidCount + 1} de ${totalInst} del programa "${courseTitle}" (S/ ${formatMoney(payment.amount)})${dueText} ya se encuentra habilitada en tu sección "Mis Pagos".`
            );
            return whatsappPhone ? (
              <div className="flex justify-end">
                <a
                  href={`https://wa.me/${whatsappPhone}?text=${reminderMsg}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-bold text-primary hover:bg-primary/20 dark:text-primary transition-colors"
                >
                  <WhatsAppLogo className="size-4" />
                  Recordar cuota {paidCount + 1}
                </a>
              </div>
            ) : null;
          }
          return null;
        }
        if (payment.status !== 'PENDING') return null;
        if (needsExpiredVoucherReview(payment, now)) {
          return reviewingExpired ? null : <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/payments?view=expired-vouchers&search=${encodeURIComponent(payment.id)}`}>Revisar reserva vencida</Link>
          </Button>;
        }
        return (
          <div className="flex justify-end gap-2"><Button
            size="sm"
            variant="outline"
            className="h-8 text-xs text-[var(--error-text)]"
            disabled={processingId === payment.id || !!payment.chargeAttemptKey}
            onClick={() => handleReject(payment.id)}
          ><XCircle className="mr-1 h-3.5 w-3.5" />Rechazar</Button>{!payment.voucherUrl && payment.method === "EFECTIVO" && <Button
            size="sm"
            className="h-8 text-xs rounded-lg shadow-sm"
            disabled={processingId === payment.id || !!payment.chargeAttemptKey || hasExpiredReservation(payment, now)}
            onClick={() => handleApprove(payment)}
          >
            {processingId === payment.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
            )}
            Confirmar efectivo
          </Button>}</div>
        );
      },
      className: "text-right",
    },
  ];

  const filters: DataTableFilter[] = [
    {
      key: "method",
      label: "Método de pago",
      options: [
        { value: "TARJETA", label: "Tarjeta" },
        { value: "YAPE", label: "Yape" },
        { value: "PLIN", label: "Plin" },
        { value: "YAPE_ONLINE", label: CULQI_WALLET_LABELS.YAPE_ONLINE },
        { value: "PLIN_QR", label: CULQI_WALLET_LABELS.PLIN_QR },
        { value: "EFECTIVO", label: "Efectivo" },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <QueryState onChange={params => {
        const view = params.get("view");
        setEnrollmentList(params.get("enrollmentList"));
        workspace.restore(params, { page: 1, search: params.get("search") ?? "", method: "", viewMode: view === "history" || view === "due" || view === "culqi-review" || view === "expired-vouchers" ? view : "pending" });
      }} />
      {enrollmentList !== null && <Button asChild variant="outline" size="sm"><Link scroll={false} href={`/dashboard/rrhh/enrollments?${new URLSearchParams(enrollmentList ? enrollmentList + "&restoreList=1" : "restoreList=1")}`}>Volver a matrículas</Link></Button>}
      <PageHeader eyebrow="Control financiero" title="Control de pagos" description="Revisa comprobantes, valida solicitudes y consulta el historial de pagos." />
      {!history && !loading && !error && vouchersToReview > 0 && <p className="flex items-center gap-2 rounded-xl border border-[var(--warning-foreground)]/20 bg-[var(--warning)] px-4 py-3 text-sm font-semibold text-[var(--warning-foreground)]"><FileImage className="size-4 shrink-0" aria-hidden="true" />{vouchersToReview} {vouchersToReview === 1 ? "comprobante listo" : "comprobantes listos"} para revisar en esta página</p>}
      <SummaryStrip items={[{ label: collectingInstallments ? "Matrículas con cuotas por cobrar" : reviewingCulqi ? "Cobros Culqi por revisar" : reviewingExpired ? "Pagos por resolver" : history ? "Pagos en el historial" : "Pagos por revisar", value: total, detail: "Según los filtros actuales" }, { label: collectingInstallments ? "Importe de la próxima cuota en esta página" : "Volumen en esta página", value: `S/ ${formatMoney(payments.reduce((sum, p) => sum + Number(p.amount || 0), 0))}` }, { label: "Comprobantes en esta página", value: payments.filter(p => p.voucherUrl).length }, { label: "Por conciliar en esta página", value: payments.filter(p => p.chargeAttemptKey).length }]} />
      {error && <div role="alert" className="workspace-note">{error}<Button variant="outline" size="sm" className="ml-3" onClick={loadPayments}>Reintentar</Button></div>}

      <div className="flex flex-wrap gap-2" aria-label="Vista de pagos">
        <Button variant={viewMode === "pending" ? "default" : "outline"} onClick={() => workspace.update({ page: 1, viewMode: "pending" })}>Pendientes</Button>
        <Button variant={viewMode === "due" ? "default" : "outline"} onClick={() => workspace.update({ page: 1, viewMode: "due" })} className="gap-1.5">
          <CalendarDays className="h-4 w-4" />
          Mensualidades por cobrar
        </Button>
        <Button variant={viewMode === "history" ? "default" : "outline"} onClick={() => workspace.update({ page: 1, viewMode: "history" })}>Historial</Button>
        <Button variant={reviewingCulqi ? "default" : "outline"} onClick={() => workspace.update({ page: 1, viewMode: "culqi-review" })}>Revisión Culqi</Button>
        <Button variant={reviewingExpired ? "default" : "outline"} onClick={() => workspace.update({ page: 1, viewMode: "expired-vouchers" })}>Pagos por resolver</Button>
        <Button
          type="button"
          variant="outline"
          className="ml-auto gap-2 cursor-pointer"
          onClick={async () => {
            if (!payments.length) {
              toast.error("No hay pagos visibles para exportar");
              return;
            }
            const headers = ["Fecha", "Operación", "Estudiante", "Correo", "Teléfono", "Curso", "Edición", "Cuota", "Método", "Monto", "Estado"];
            const rows = payments.map((p) => {
              const totalInst = paymentInstallmentTotal(p);
              const currInst = Math.max(1, Number(p.installmentNumber ?? 1));
              return [
                p.createdAt ? new Date(p.createdAt) : null,
                p.operationNumber || `ORD-${p.id.slice(0, 8).toUpperCase()}`,
                `${p.enrollment?.user?.firstName || ""} ${p.enrollment?.user?.lastName || ""}`.trim(),
                p.enrollment?.user?.email || "",
                p.enrollment?.user?.phone || "",
                p.enrollment?.cohort?.course?.name || "",
                p.enrollment?.cohort?.name || "",
                totalInst > 1 ? `Mensualidad ${currInst}/${totalInst}` : "Pago único",
                p.method,
                Number(p.amount),
                p.status,
              ];
            });
            try {
              const name = collectingInstallments ? "mensualidades-por-cobrar" : reviewingExpired ? "pagos-por-resolver" : viewMode === "history" ? "pagos-historial" : "pagos-pendientes";
              await downloadWorkbook(headers, rows, name + "-" + new Date().toISOString().slice(0, 10), "Pagos");
              toast.success("Reporte de pagos descargado");
            } catch { toast.error("No se pudo descargar el reporte de pagos."); }
          }}
        >
          <Download className="h-4 w-4" />
          Exportar Excel
        </Button>
      </div>

      <DataTable
        data={payments}
        columns={columns}
        filters={filters}
        loading={loading}
        searchPlaceholder="Buscar por nombre, curso, método..."
        emptyMessage={reviewingExpired ? "No hay comprobantes de reservas vencidas por resolver." : collectingInstallments ? "No hay mensualidades por cobrar." : reviewingCulqi ? "No hay cobros de Culqi por revisar." : history ? "No hay pagos aprobados o rechazados." : "No hay pagos pendientes por validar."}
        emptyIcon={<CheckCircle2 className="h-12 w-12 text-success-foreground opacity-50 mb-2" />}
        pageSize={Math.max(payments.length, 1)}
        serverPagination={{ page, pageSize, total, search, filters: { method }, onPageChange: setPage, onSearchChange: value => workspace.update({ search: value, page: 1 }), onFilterChange: (_, value) => workspace.update({ method: value, page: 1 }) }}
      />

      {/* Voucher Lightbox / Preview Modal */}
      {previewVoucher && (
        <Modal title="Revisión del comprobante de pago" onClose={() => { if (!processingId) setPreviewVoucher(null); }}>
          <div className="relative bg-card border border-border rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <button
              onClick={() => setPreviewVoucher(null)}
              disabled={!!processingId}
              aria-label="Cerrar comprobante"
              className="absolute right-4 top-4 text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="border-b border-border/60 pb-3">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <FileImage className="h-5 w-5 text-primary" />
                Comprobante de Pago — {previewVoucher.payment.method}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Estudiante: <strong className="text-foreground">{previewVoucher.payment.enrollment?.user?.firstName} {previewVoucher.payment.enrollment?.user?.lastName}</strong> ({previewVoucher.payment.enrollment?.user?.email})
              </p>
              <p className="text-xs text-muted-foreground">
                Curso: <strong className="text-foreground">{previewVoucher.payment.enrollment?.cohort?.course?.name}</strong> — Monto: <strong className="text-primary font-mono text-sm">S/ {formatMoney(previewVoucher.payment.amount)}</strong>
              </p>
            </div>

            {/* Voucher Image / PDF Display */}
            <div className="bg-brand-ink/80 rounded-xl overflow-hidden border border-border/50 flex justify-center items-center min-h-[300px] max-h-[500px]">
              {(previewVoucher.payment.voucherUrl?.toLowerCase().endsWith(".pdf") || /\.pdf($|\?)/i.test(previewVoucher.url)) ? (
                <iframe src={previewVoucher.url} className="w-full h-[460px] bg-white" title="Comprobante PDF" />
              ) : voucherImageError ? (
                <div className="p-8 text-center text-[var(--error-text)] font-semibold">
                  <p>No se pudo cargar la imagen del comprobante.</p>
                  <p className="text-xs text-muted-foreground mt-2">Puedes abrir el comprobante en otra pestaña para revisarlo.</p>
                </div>
              ) : (
                <Image
                  unoptimized
                  width={800}
                  height={600}
                  src={previewVoucher.url}
                  alt="Comprobante de Pago"
                  className="max-h-[480px] w-auto object-contain rounded-lg shadow-lg"
                  onError={() => setVoucherImageError(true)}
                />
              )}
            </div>

            {reviewingExpired && <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-sm">
              <p className="font-semibold">Reserva vencida · {previewVoucher.payment.availableSeats ?? 0} cupos disponibles</p>
              {canResolvePayment && <>
                <label htmlFor="expired-review-note" className="block font-medium">Resultado de la revisión</label>
                <textarea id="expired-review-note" rows={3} minLength={5} maxLength={500} value={expiredReviewNote}
                  disabled={!!processingId} onChange={event => setExpiredReviewNote(event.target.value)}
                  className="w-full rounded-lg border border-input bg-background p-2" />
                <p className="text-xs text-muted-foreground">Confirma el abono antes de activar. Si el caso ya se atendió por otra vía, registra qué se resolvió antes de cerrarlo.</p>
              </>}
            </div>}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <a
                href={previewVoucher.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-semibold"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir imagen en pestaña nueva
              </a>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={!!processingId} onClick={() => setPreviewVoucher(null)} className="rounded-xl">
                  Cerrar
                </Button>
                {reviewingExpired && canResolvePayment && <>
                  <Button variant="outline" disabled={!!processingId || expiredReviewNote.trim().length < 5 || !previewVoucher.payment.approvalVersion} onClick={() => resolveExpiredPayment(previewVoucher.payment, "CLOSE")}>Cerrar sin activar</Button>
                  <Button disabled={!!processingId || expiredReviewNote.trim().length < 5 || !previewVoucher.payment.approvalVersion || !previewVoucher.payment.availableSeats} onClick={() => resolveExpiredPayment(previewVoucher.payment, "ACTIVATE")}>Aprobar y activar</Button>
                </>}
                {!reviewingExpired && previewVoucher.payment.status === "PENDING" && <Button
                  disabled={!previewVoucher.payment.approvalVersion || processingId === previewVoucher.payment.id || !!previewVoucher.payment.chargeAttemptKey || previewVoucher.payment.method === "TARJETA" || isCulqiWallet(previewVoucher.payment.method) || hasExpiredReservation(previewVoucher.payment, now)}
                  onClick={() => handleApprove(previewVoucher.payment)}
                  className="rounded-xl px-6"
                >
                  {processingId === previewVoucher.payment.id ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                  )}
                  Aprobar y Validar Pago
                </Button>}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {reviewPayment && (
        <Modal title="Registrar resolución de Culqi" onClose={() => { if (!processingId) setReviewPayment(null); }}>
          <form onSubmit={submitReview} className="space-y-4 rounded-2xl bg-card p-6">
            <h2 className="text-xl font-semibold">Registrar resolución de Culqi</h2>
            <p className="text-sm text-muted-foreground">Verifica el cargo en Culqi. Registra la devolución o regularización ya realizada.</p>
            <p className="break-all text-sm font-medium">{reviewPayment.culqiChargeId || reviewPayment.culqiOrderId}</p>
            <label className="block text-sm font-medium" htmlFor="culqi-review-note">Detalle de la resolución</label>
            <textarea id="culqi-review-note" required minLength={5} maxLength={500} rows={3}
              value={reviewNote} onChange={event => setReviewNote(event.target.value)}
              className="w-full rounded-lg border border-input bg-background p-2" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={!!processingId} onClick={() => setReviewPayment(null)}>Cancelar</Button>
              <Button type="submit" disabled={!!processingId || reviewNote.trim().length < 5}>Guardar resolución</Button>
            </div>
          </form>
        </Modal>
      )}

      {rejectionPaymentId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="rejection-title">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Seguimiento del pago</p>
                <h2 id="rejection-title" className="mt-1 text-xl font-bold text-foreground">Rechazar comprobante</h2>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setRejectionPaymentId(null)} aria-label="Cerrar">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">Escribe un motivo claro. El estudiante podrá verlo y corregir su registro.</p>
            <label htmlFor="rejection-reason" className="mt-5 block text-sm font-semibold text-foreground">Motivo del rechazo</label>
            <textarea
              id="rejection-reason"
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
              placeholder="Ej.: El comprobante no permite verificar el monto o la fecha."
              rows={4}
              maxLength={500}
              className="mt-2 w-full resize-y rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring/40"
              autoFocus
            />
            <p className="mt-1 text-right text-xs text-muted-foreground">{rejectionReason.length}/500</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRejectionPaymentId(null)}>Cancelar</Button>
              <Button variant="destructive" disabled={rejectionReason.trim().length < 5 || processingId === rejectionPaymentId} onClick={() => void submitRejection()}>
                {processingId === rejectionPaymentId && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirmar rechazo
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
