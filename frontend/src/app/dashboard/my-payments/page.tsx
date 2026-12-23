"use client";

import { ACADEMY_NAME } from "@/lib/brand";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";

import { printPaymentReceipt } from "@/components/payments/payment-receipt";
import { TransferAccountDetails } from "@/components/payments/transfer-account";
import { VoucherPdfPreview } from "@/components/payments/voucher-pdf-preview";
import { QueryState } from "@/components/dashboard/query-state";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  AlertCircle,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CreditCard,
  ExternalLink,
  FileImage,
  Loader2,
  PlusCircle,
  Printer,
  RotateCcw,
  Upload,
  UserCheck,
  X,
  XCircle,
  ZoomIn,
} from "lucide-react";
import { fetchApi, getErrorMessage, resolveFileUrl } from "@/lib/api";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import { formatMoney } from "@/lib/money";
import type { Payment, PaymentInstructions, PlatformSettings } from "@/types/domain";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/dashboard/empty-state";
import { TablePagination } from "@/components/dashboard/table-pagination";
import { MetricCard } from "@/components/dashboard/metric-card";
import { useAuth } from "@/components/auth-provider";
import { toast } from "sonner";
import { CULQI_WALLET_LABELS, isCulqiWallet, type CulqiWalletMethod } from "@/lib/culqi-wallets";
import { ReservationDeadline, reservationExpired } from "@/components/payments/reservation-deadline";
import { useSessionClock } from "@/lib/class-sessions";

const statusMeta: Record<string, { label: string; tone: StatusTone; icon: typeof Clock3 }> = {
  COMPLETED: { label: "Pago aprobado", tone: "success", icon: CheckCircle2 },
  PENDING: { label: "Pendiente de validación", tone: "warning", icon: Clock3 },
  REJECTED: { label: "Rechazado", tone: "error", icon: XCircle },
};

const METHOD_LABELS: Record<string, string> = {
  ...CULQI_WALLET_LABELS,
  YAPE: "Yape",
  PLIN: "Plin",
  EFECTIVO: "Efectivo / Admisión",
  TARJETA: "Tarjeta en línea",
  TRANSFER: "Transferencia bancaria",
  CARD: "Tarjeta",
  CASH: "Efectivo",
};

interface TeacherPayroll {
  id: string;
  period: string;
  baseSalary: string | number;
  bonuses: string | number;
  deductions: string | number;
  totalAmount: string | number;
  status: "PENDING" | "PAID";
  paymentDate?: string | null;
  createdAt: string;
}

interface TeacherPayrollResponse {
  data: TeacherPayroll[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  summary: {
    totalPaid: string;
    totalPending: string;
    baseSalary: string;
    position?: string;
    department?: string;
  };
}

function formatPeriod(period: string) {
  const [year, month] = period.split("-");
  const monthNames = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  const mIndex = parseInt(month, 10) - 1;
  return `${monthNames[mIndex] || month} ${year}`;
}

function voucherUrl(rawUrl?: string | null) {
  return resolveFileUrl(rawUrl);
}

export default function MyPaymentsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const now = useSessionClock();
  const hasRole = (target: string) =>
    Boolean(
      user?.roles?.some((r) => {
        const name = typeof r === "string" ? r : (r as { role?: { name?: string }; name?: string })?.role?.name || (r as { name?: string })?.name;
        return name?.toUpperCase() === target;
      })
    );

  const isDocente = hasRole("DOCENTE");
  const isRrhh = hasRole("RRHH");
  const canViewTeachingServices = isDocente || isRrhh || hasRole("ADMIN");

  // Tab activo: por defecto honorarios si es docente o RRHH
  const [selectedTab, setActiveTab] = useState<"services" | "purchases" | null>(null);
  const activeTab = selectedTab ?? (isDocente || isRrhh ? "services" : "purchases");

  // Estados para Pagos de Alumno (Compras de cursos)
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [paymentInstructions, setPaymentInstructions] = useState<PaymentInstructions | null>(null);
  const [walletsAvailable, setWalletsAvailable] = useState(false);
  const [loadingStudent, setLoadingStudent] = useState(true);
  const [studentError, setStudentError] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [linkedPaymentId, setLinkedPaymentId] = useState("");
  const [studentTotal, setStudentTotal] = useState(0);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [previewVoucher, setPreviewVoucher] = useState<{ payment: Payment; url: string; label?: string } | null>(null);
  const [voucherImageError, setVoucherImageError] = useState(false);

  // Modal para pagar siguiente mensualidad
  const [installmentModal, setInstallmentModal] = useState<{
    payment: Payment;
    nextNumber: number;
    total: number;
    enabled?: boolean;
  } | null>(null);
  const [installmentMethod, setInstallmentMethod] = useState<"YAPE" | "PLIN" | "EFECTIVO" | CulqiWalletMethod>("YAPE");
  const [installmentFile, setInstallmentFile] = useState<File | null>(null);
  const [submittingInstallment, setSubmittingInstallment] = useState(false);
  const [installmentError, setInstallmentError] = useState("");

  // Estados para Pagos de Docente (Honorarios / Nómina)
  const [teacherPayrolls, setTeacherPayrolls] = useState<TeacherPayroll[]>([]);
  const [teacherSummary, setTeacherSummary] = useState<TeacherPayrollResponse["summary"]>({
    totalPaid: "0",
    totalPending: "0",
    baseSalary: "0",
  });
  const [loadingTeacher, setLoadingTeacher] = useState(true);
  const [teacherError, setTeacherError] = useState("");
  const [teacherPage, setTeacherPage] = useState(1);
  const [teacherTotal, setTeacherTotal] = useState(0);

  const pageSize = 20;

  // Cargar pagos de compras (alumno)
  const loadStudentPayments = useCallback((targetPage = studentPage) => {
    const query = new URLSearchParams({ page: String(targetPage), limit: String(pageSize), ...(linkedPaymentId ? { paymentId: linkedPaymentId } : {}) });
    return fetchApi(`/payments/my-payments?${query}`).then((response) => {
      setPayments(response?.data || []);
      setStudentTotal(response?.pagination?.total || 0);
    });
  }, [studentPage, linkedPaymentId]);

  // Cargar nóminas / honorarios del docente
  const loadTeacherPayrolls = useCallback((targetPage = teacherPage) => {
    return fetchApi(`/rrhh/my-payroll?page=${targetPage}&limit=${pageSize}`).then(
      (response: TeacherPayrollResponse) => {
        setTeacherPayrolls(response?.data || []);
        setTeacherTotal(response?.pagination?.total || 0);
        if (response?.summary) {
          setTeacherSummary(response.summary);
        }
      }
    );
  }, [teacherPage]);

  const refreshAll = useEffectEvent(() => {
    if (activeTab === "services" || isDocente) {
      void loadTeacherPayrolls(teacherPage).catch(() => undefined);
    }
    void loadStudentPayments(studentPage).catch(() => undefined);
  });

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") refreshAll();
    };
    window.addEventListener("academy:data-changed", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("academy:data-changed", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    fetchApi("/payments/checkout-options")
      .then((options) => setWalletsAvailable(Boolean(options?.culqiPublicKey)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    fetchCatalogApi<PlatformSettings>("/settings/public", "settings")
      .then(setSettings)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!installmentModal) return;
    const controller = new AbortController();
    fetchApi("/settings/payment-instructions", { signal: controller.signal })
      .then(setPaymentInstructions)
      .catch(() => undefined);
    return () => controller.abort();
  }, [installmentModal]);

  useEffect(() => {
    if (canViewTeachingServices) {
      loadTeacherPayrolls(teacherPage)
        .catch((err) => setTeacherError(getErrorMessage(err, "No se pudieron cargar tus honorarios")))
        .finally(() => setLoadingTeacher(false));
    }
  }, [canViewTeachingServices, teacherPage, loadTeacherPayrolls]);

  useEffect(() => {
    loadStudentPayments(studentPage)
      .catch((err) => setStudentError(getErrorMessage(err, "No se pudo cargar tu historial de pagos")))
      .finally(() => setLoadingStudent(false));
  }, [studentPage, loadStudentPayments]);

  // Subir voucher de estudiante
  const handleVoucherFileChange = async (paymentId: string, file?: File | null) => {
    if (!file) return;
    setUploadingId(paymentId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetchApi(`/payments/${paymentId}/voucher`, {
        method: "POST",
        body: formData,
      });
      toast.success(res?.message || "Comprobante adjuntado con éxito");
      await loadStudentPayments(studentPage);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "No se pudo subir el comprobante"));
    } finally {
      setUploadingId(null);
    }
  };

  const handleOpenInstallmentModal = (payment: Payment, nextNumber: number, total: number) => {
    const defaultMethod = walletsAvailable && payment.enrollment?.cohort?.id && isCulqiWallet(payment.method)
      ? payment.method :
      payment.method === "PLIN" || payment.method === "EFECTIVO" ? payment.method : "YAPE";
    setInstallmentMethod(defaultMethod);
    setInstallmentFile(null);
    setInstallmentError("");
    setInstallmentModal({ payment, nextNumber, total: Math.max(total, nextNumber) });
  };

  const handleDownloadReceipt = (
    payment: Payment,
    installmentNum: number,
  ) => {
    const cohort = payment.enrollment?.cohort;
    const courseName = cohort?.course?.name || cohort?.name || "Programa Académico";
    const cohortName = cohort?.name || "Edición General";
    const totalInst = Math.max(
      1,
      Number(payment.totalInstallments ?? 1),
    );
    const targetInst = installmentNum;
    const history = payment.installmentHistory?.find(
      (entry) => entry.installmentNumber === targetInst && entry.status === "COMPLETED",
    );
    const isCurrent = targetInst === (payment.installmentNumber ?? 1) && payment.status === "COMPLETED";
    if (!history && !isCurrent) {
      toast.error("Aún no hay una constancia disponible para esta cuota.");
      return;
    }
    const conceptLabel =
      totalInst > 1
        ? `Cuota / Mensualidad ${targetInst} de ${totalInst}`
        : "Matrícula / Pago Único de Programa";
    const baseCode = payment.operationNumber || `ORD-${payment.id.slice(0, 8).toUpperCase()}`;
    const opCode = history?.operationNumber || (totalInst > 1 ? `${baseCode}-M${targetInst}` : baseCode);
    const amountFormatted = formatMoney(history?.amount ?? payment.amount);
    const method = history ? history.method : payment.method;
    const methodLabel = method ? METHOD_LABELS[method] || method : "Sin método registrado";
    const dateRaw = history ? history.validatedAt : payment.validatedAt || payment.createdAt;
    const dateFormatted = dateRaw
      ? new Date(dateRaw).toLocaleDateString("es-PE", {
          day: "2-digit",
          month: "long",
          year: "numeric",
          timeZone: "America/Lima",
        })
      : "Sin fecha registrada";
    const studentName =
      `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || "Estudiante";
    const academyName = settings?.academyName || ACADEMY_NAME;

    if (!printPaymentReceipt({
      academyName, supportEmail: settings?.supportEmail, whatsappNumber: settings?.whatsappNumber,
      courseName, cohortName, studentName, email: user?.email || "-", dateFormatted,
      methodLabel, conceptLabel, amountFormatted, opCode,
    })) {
      toast.error("Permite las ventanas emergentes para descargar tu constancia en PDF.");
    }
  };

  const handleSubmitNextInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!installmentModal) return;
    setSubmittingInstallment(true);
    setInstallmentError("");
    const { payment, nextNumber } = installmentModal;
    let enabled = installmentModal.enabled ?? false;
    try {
      const cohortId = payment.enrollment?.cohort?.id;
      if (isCulqiWallet(installmentMethod) && !cohortId) {
        throw new Error("No pudimos identificar la edición de la cuota.");
      }
      if (!enabled) {
        await fetchApi("/payments/" + payment.id + "/next-installment", {
          method: "POST",
          body: JSON.stringify({ method: installmentMethod }),
        });
        enabled = true;
        setInstallmentModal({ ...installmentModal, enabled });
      }

      if (isCulqiWallet(installmentMethod) && cohortId) {
        setInstallmentModal(null);
        router.push(`/dashboard/checkout?cohortId=${encodeURIComponent(cohortId)}`);
        return;
      }

      if (installmentFile) {
        const formData = new FormData();
        formData.append("file", installmentFile);
        await fetchApi("/payments/" + payment.id + "/voucher", { method: "POST", body: formData });
        toast.success("Mensualidad " + nextNumber + " registrada y comprobante enviado a validación.");
      } else {
        toast.success("Mensualidad " + nextNumber + " habilitada. Ahora puedes adjuntar tu comprobante.");
      }
      setInstallmentModal(null);
      setInstallmentFile(null);
    } catch (error: unknown) {
      setInstallmentError(getErrorMessage(error, enabled
        ? "No se pudo subir el comprobante. Intenta de nuevo."
        : "No se pudo habilitar la mensualidad."));
    } finally {
      if (enabled) {
        await loadStudentPayments(studentPage)
          .then(() => setStudentError(""))
          .catch(() => setStudentError("No se pudo actualizar la lista de pagos."));
      }
      setSubmittingInstallment(false);
    }
  };

  return (
    <div className="space-y-6">
      <QueryState onChange={params => {
        const id = params.get("paymentId") ?? params.get("payment") ?? "";
        const valid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : "";
        setLinkedPaymentId(valid);
        if (valid) {
          setStudentPage(1);
          setActiveTab("purchases");
        }
      }} />
      <PageHeader
        eyebrow="Finanzas Personales"
        title={isDocente ? "Mis Pagos y Honorarios" : "Mis Pagos"}
        description={
          isDocente
            ? "Revisa los pagos y liquidaciones correspondientes a tus servicios docentes y honorarios."
            : "Revisa el estado de tus inscripciones, cronograma de mensualidades y comprobantes."
        }
      />
      {linkedPaymentId && <Button asChild variant="outline" size="sm"><Link href="/dashboard/my-payments">Ver todos mis pagos</Link></Button>}

      {/* Tabs si el usuario es docente (o tiene ambos roles) */}
      {canViewTeachingServices && (
        <div className="flex border-b border-border/70">
          <button
            type="button"
            onClick={() => setActiveTab("services")}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === "services"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Banknote className="h-4 w-4" />
            Pagos por Mis Servicios Docentes
            {teacherTotal > 0 && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                {teacherTotal}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("purchases")}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === "purchases"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <CreditCard className="h-4 w-4" />
            Mis Compras de Cursos
            {studentTotal > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {studentTotal}
              </span>
            )}
          </button>
        </div>
      )}

      {/* ─────────────────── VISTA DOCENTE: HONORARIOS / SERVICIOS ─────────────────── */}
      {canViewTeachingServices && activeTab === "services" && (
        <div className="space-y-6">
          {/* KPI Cards de Honorarios */}
          <div className="grid gap-3 sm:grid-cols-4">
            <MetricCard
              icon={Banknote}
              value={`S/ ${formatMoney(teacherSummary.baseSalary || 0)}`}
              label="Honorario mensual pactado"
              tone="primary"
            />
            <MetricCard
              icon={CheckCircle2}
              value={`S/ ${formatMoney(teacherSummary.totalPaid || 0)}`}
              label="Total cobrado / abonado"
              tone="success"
            />
            <MetricCard
              icon={Clock3}
              value={`S/ ${formatMoney(teacherSummary.totalPending || 0)}`}
              label="Pendiente de abono"
              tone="warning"
            />
            <MetricCard
              icon={UserCheck}
              value={teacherSummary.position || "Docente"}
              label="Cargo / Especialidad"
              tone="info"
            />
          </div>

          {loadingTeacher ? (
            <div role="status" aria-label="Cargando pagos docentes" aria-busy="true" className="space-y-3">
              <span className="sr-only">Cargando pagos docentes…</span>
              {Array.from({ length: 3 }, (_, idx) => (
                <div key={idx} aria-hidden="true" className="space-y-2.5 rounded-2xl border border-border bg-card p-5">
                  <div className="shimmer-loading h-5 w-44 rounded-md" />
                  <div className="shimmer-loading h-4 w-64 rounded-md" />
                </div>
              ))}
            </div>
          ) : teacherError ? (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive">
              <AlertCircle className="h-5 w-5 shrink-0" />
              {teacherError}
            </div>
          ) : !teacherPayrolls.length ? (
            <div className="rounded-2xl border border-border/70 bg-card p-12 text-center shadow-sm">
              <Banknote className="mx-auto h-12 w-12 text-muted-foreground/50" />
              <h3 className="mt-4 text-lg font-bold text-foreground">No hay pagos registrados para este periodo</h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                Cuando Administración o Recursos Humanos genere la nómina de tus clases u honorarios del mes,
                aparecerá detallada aquí con su estado y fecha de depósito.
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <Button variant="outline" asChild>
                  <Link href="/dashboard/my-contracts">Revisar mis contratos vigentes</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/dashboard/classes">Ver mis clases activas</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
                <div className="border-b border-border/60 p-4 sm:p-5">
                  <h3 className="font-semibold text-foreground">Historial de liquidaciones y pagos de servicios</h3>
                  <p className="text-xs text-muted-foreground">
                    Detalle de honorarios mensuales, bonificaciones por horas dictadas y retenciones.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table data-mobile-records className="w-full text-left text-sm">
                    <thead className="border-b border-border/60 bg-muted/30 text-xs font-semibold uppercase text-muted-foreground">
                      <tr>
                        <th className="px-5 py-3.5">Período</th>
                        <th className="px-4 py-3.5">Honorario base</th>
                        <th className="px-4 py-3.5">Bonos / Adicionales</th>
                        <th className="px-4 py-3.5">Deducciones</th>
                        <th className="px-4 py-3.5">Monto Neto Total</th>
                        <th className="px-4 py-3.5">Estado</th>
                        <th className="px-5 py-3.5">Fecha de abono</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {teacherPayrolls.map((payroll) => {
                        const isPaid = payroll.status === "PAID";
                        return (
                          <tr key={payroll.id} className="transition hover:bg-muted/30">
                            <td data-label="Período" className="px-5 py-4 font-semibold text-foreground">
                              {formatPeriod(payroll.period)}
                              <span className="block text-[11px] font-normal text-muted-foreground">
                                Ref: {payroll.period}
                              </span>
                            </td>
                            <td data-label="Honorario base" className="px-4 py-4 whitespace-nowrap tabular-nums text-muted-foreground">
                              S/ {formatMoney(payroll.baseSalary)}
                            </td>
                            <td data-label="Bonos / Adicionales" className="px-4 py-4 whitespace-nowrap tabular-nums text-success-foreground">
                              +S/ {formatMoney(payroll.bonuses)}
                            </td>
                            <td data-label="Deducciones" className="px-4 py-4 whitespace-nowrap tabular-nums text-[var(--error-text)]">
                              -S/ {formatMoney(payroll.deductions)}
                            </td>
                            <td data-label="Monto Neto Total" className="px-4 py-4 whitespace-nowrap font-bold tabular-nums text-foreground">
                              S/ {formatMoney(payroll.totalAmount)}
                            </td>
                            <td data-label="Estado" className="px-4 py-4">
                              <StatusBadge tone={isPaid ? "success" : "warning"} icon={isPaid ? CheckCircle2 : Clock3}>
                                {isPaid ? "Abonado / Pagado" : "Pendiente de abono"}
                              </StatusBadge>
                            </td>
                            <td data-label="Fecha de abono" className="px-5 py-4 text-xs text-muted-foreground">
                              {payroll.paymentDate ? (
                                <span className="font-medium text-foreground">
                                  {new Date(payroll.paymentDate).toLocaleDateString("es-PE", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                </span>
                              ) : (
                                "Por coordinar con Administración"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <TablePagination
                page={teacherPage}
                pageSize={pageSize}
                total={teacherTotal}
                onPageChange={setTeacherPage}
              />
            </div>
          )}
        </div>
      )}

      {/* ─────────────────── VISTA ESTUDIANTE: COMPRAS DE CURSOS ─────────────────── */}
      {(!canViewTeachingServices || activeTab === "purchases") && (
        <div className="space-y-4">
          {studentError && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {studentError}
            </div>
          )}

          {loadingStudent ? (
            <div role="status" aria-label="Cargando mis pagos" aria-busy="true" className="space-y-4">
              <span className="sr-only">Cargando pagos…</span>
              {Array.from({ length: 3 }, (_, idx) => (
                <div key={idx} aria-hidden="true" className="space-y-3 rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2">
                    <div className="shimmer-loading h-5 w-28 rounded-full" />
                    <div className="shimmer-loading h-5 w-24 rounded-full" />
                  </div>
                  <div className="shimmer-loading h-5 w-2/3 rounded-md" />
                  <div className="shimmer-loading h-4 w-1/2 rounded-md" />
                </div>
              ))}
            </div>
          ) : !payments.length ? (
            <EmptyState
              icon={<CreditCard className="h-6 w-6" />}
              title="No tienes pagos de cursos registrados"
              description="Cuando te matricules en un programa o curso, podrás revisar aquí los vouchers, estados de pago y mensualidades."
              action={
                <Link href="/dashboard/catalog">
                  <Button>Ver cursos disponibles</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {payments.map((payment) => {
                const culqiReviewPending = Boolean(payment.culqiReviewRequiredAt && !payment.culqiReviewResolvedAt);
                const meta = culqiReviewPending ? statusMeta.PENDING : statusMeta[payment.status] || statusMeta.PENDING;
                const walletPayment = isCulqiWallet(payment.method);
                const onlinePayment = walletPayment || payment.method === "TARJETA" || Boolean(payment.culqiOrderId);
                const cohort = payment.enrollment?.cohort;
                const courseName = cohort?.course?.name || cohort?.name || "Programa";
                const cleanWhatsapp = (settings?.whatsappNumber || "").replace(/[^0-9]/g, "");

                const totalInstallments = Math.max(
                  1,
                  Number(payment.totalInstallments ?? 1),
                );
                const currentInstallment = Math.max(1, Number(payment.installmentNumber ?? 1));
                const paidInstallments =
                  payment.status === "COMPLETED"
                    ? Math.max(1, Number(payment.paidInstallments ?? 1), currentInstallment)
                    : Number(payment.paidInstallments ?? 0);
                const historyItems = Array.isArray(payment.installmentHistory)
                  ? payment.installmentHistory
                  : [];

                const expiresAt = payment.status === "PENDING" && paidInstallments === 0 ? payment.enrollment?.reservationExpiresAt : null;
                const expired = reservationExpired(expiresAt, now);
                const awaitingVoucherReview = payment.status === "PENDING" && Boolean(payment.voucherUrl) && !onlinePayment;
                const statusLabel = culqiReviewPending ? "Cobro en revisión"
                  : awaitingVoucherReview ? "Comprobante en revisión"
                  : expired ? "Reserva vencida"
                  : payment.status === "PENDING" && payment.method === "EFECTIVO" ? "Pago por coordinar"
                  : payment.status === "PENDING" && !payment.voucherUrl ? "Pendiente de pago"
                  : meta.label;
                const canActOnPayment = payment.status === "PENDING" && !culqiReviewPending && !expired;
                const canResumeTransfer = canActOnPayment && paidInstallments === 0 && !payment.voucherUrl && cohort?.id && (payment.method === "YAPE" || payment.method === "PLIN");
                const canAccessCourse = cohort?.id && (payment.enrollment?.status === "ACTIVE" || payment.enrollment?.status === "COMPLETED");
                const coordinateCash = canActOnPayment && payment.method === "EFECTIVO" && !payment.voucherUrl && Boolean(cleanWhatsapp);
                const uploadLabel = payment.voucherUrl ? "Cambiar comprobante" : "Subir comprobante";

                const hasPendingNextMonth =
                  !culqiReviewPending && payment.status === "COMPLETED" && paidInstallments < totalInstallments;

                const operation = payment.operationNumber || payment.id;
                const waText = encodeURIComponent(
                  `Hola, quiero coordinar el pago ${operation}${
                    totalInstallments > 1 ? ` (cuota ${currentInstallment} de ${totalInstallments})` : ""
                  } para el curso ${courseName}.`
                );

                return (
                  <Card key={payment.id} id={`payment-${payment.id}`} className="overflow-hidden border border-border/70 shadow-sm">
                    <CardContent className="flex flex-col gap-4 p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge tone={meta.tone} icon={meta.icon}>{statusLabel}</StatusBadge>
                            {totalInstallments > 1 ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                                <CalendarDays className="h-3 w-3" />
                                Mensualidad {currentInstallment} de {totalInstallments}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                Pago único
                              </span>
                            )}
                            <span className="text-xs text-muted-foreground">
                              Método: <strong>{METHOD_LABELS[payment.method] || payment.method}</strong>
                            </span>
                          </div>
                          <h3 title={courseName} className="text-base font-bold text-foreground truncate">{courseName}</h3>
                          {cohort?.name && cohort.name !== courseName && (
                            <p title={cohort.name} className="text-xs text-muted-foreground truncate">Edición: {cohort.name}</p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            Operación:{" "}
                            <strong className="font-mono text-foreground">
                              {payment.operationNumber || `ORD-${payment.id.slice(0, 8).toUpperCase()}`}
                            </strong>{" "}
                            · {totalInstallments > 1 ? `Monto por mensualidad:` : `Monto:`}{" "}
                            <strong className="text-foreground">S/ {formatMoney(payment.amount)}</strong>
                          </p>
                          {payment.nextDueDate && paidInstallments < totalInstallments && <p className="text-sm font-semibold">Próximo vencimiento {new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "America/Lima" }).format(new Date(payment.nextDueDate))}</p>}
                          {!culqiReviewPending && <ReservationDeadline expiresAt={expiresAt} now={now} />}
                          {culqiReviewPending ? (
                            <p className="text-sm text-muted-foreground">Admisión está revisando el cobro. Si ya se debitó, consulta esta operación antes de volver a pagar.</p>
                          ) : awaitingVoucherReview ? (
                            <p className="text-sm text-muted-foreground">{expired ? "Admisión revisará tu comprobante aunque la reserva haya vencido. Te avisaremos cuando haya una decisión." : "Recibimos tu comprobante. Te avisaremos cuando termine la revisión."}</p>
                          ) : expired ? (
                            <p className="text-sm text-muted-foreground">{payment.voucherUrl || onlinePayment
                              ? "Si ya pagaste, comunícate con Admisión antes de volver a pagar."
                              : "Consulta la disponibilidad del curso para reservar de nuevo."}</p>
                          ) : payment.status === "PENDING" ? (
                            <p className="text-sm text-muted-foreground">{onlinePayment
                              ? "Confirma la operación en Culqi. El pago se actualizará al recibir la confirmación."
                              : payment.method === "EFECTIVO" ? "Coordina el pago en efectivo con Admisión." : "Adjunta el comprobante después de realizar el pago."}</p>
                          ) : payment.status === "COMPLETED" && payment.enrollment?.status === "ACTIVE" ? (
                            <p className="text-sm text-muted-foreground">Tu matrícula está activa. Ya puedes entrar al aula.</p>
                          ) : payment.status === "REJECTED" && (
                            <p className="break-words text-sm text-muted-foreground">{payment.rejectionReason || "Consulta con Admisión cómo completar este pago."}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canAccessCourse && <Button asChild size="sm" variant={payment.status === "COMPLETED" && !hasPendingNextMonth && !culqiReviewPending ? "default" : "outline"}><Link href={`/dashboard/my-courses/${encodeURIComponent(cohort.id)}${payment.enrollment?.status === "ACTIVE" && paidInstallments <= 1 ? "#primera-clase" : ""}`}>Entrar al aula</Link></Button>}
                          {expired && !culqiReviewPending && !payment.voucherUrl && !onlinePayment && cohort?.id && <Button asChild size="sm"><Link href={`/dashboard/checkout?cohortId=${encodeURIComponent(cohort.id)}`}>Consultar disponibilidad</Link></Button>}
                          {payment.voucherUrl && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => {
                                setVoucherImageError(false);
                                setPreviewVoucher({
                                  payment,
                                  url: voucherUrl(payment.voucherUrl),
                                  label:
                                    totalInstallments > 1
                                      ? `Mensualidad ${currentInstallment} de ${totalInstallments}`
                                      : undefined,
                                });
                              }}
                            >
                              <ZoomIn className="h-3.5 w-3.5" />
                              Ver comprobante
                            </Button>
                          )}
                          {(payment.status === "COMPLETED" || paidInstallments > 0) && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1.5 text-primary cursor-pointer"
                              onClick={() =>
                                handleDownloadReceipt(
                                  payment,
                                  payment.status === "COMPLETED" ? currentInstallment : paidInstallments
                                )
                              }
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Constancia PDF
                            </Button>
                          )}
                          {canActOnPayment && walletPayment && cohort?.id && (
                            <Button asChild size="sm">
                              <Link href={`/dashboard/checkout?cohortId=${encodeURIComponent(cohort.id)}`}>
                                Continuar pago en línea
                              </Link>
                            </Button>
                          )}
                          {canResumeTransfer && (
                            <Button asChild size="sm">
                              <Link href={`/dashboard/checkout?cohortId=${encodeURIComponent(cohort.id)}`}>Ver datos de pago</Link>
                            </Button>
                          )}
                          {canActOnPayment && !onlinePayment && !canResumeTransfer && (
                            <label className="inline-flex cursor-pointer rounded-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
                              <input
                                type="file"
                                accept="image/*,.pdf"
                                className="sr-only"
                                aria-label={uploadLabel}
                                disabled={uploadingId === payment.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  void handleVoucherFileChange(payment.id, file);
                                  e.currentTarget.value = "";
                                }}
                              />
                              <span className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition ${awaitingVoucherReview || coordinateCash ? "border-input text-foreground hover:bg-accent" : "border-transparent bg-primary text-primary-foreground hover:bg-primary/90"}`}>
                                {uploadingId === payment.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Upload className="h-3.5 w-3.5" />
                                )}
                                {uploadLabel}
                              </span>
                            </label>
                          )}
                          {(payment.status === "PENDING" || payment.status === "REJECTED" || culqiReviewPending) && cleanWhatsapp && (
                            <Button asChild size="sm" variant={coordinateCash ? "default" : "outline"} className="gap-1.5">
                              <a href={`https://wa.me/${cleanWhatsapp}?text=${waText}`} target="_blank" rel="noreferrer">
                                <WhatsAppLogo className="size-4" />
                                {coordinateCash ? "Coordinar por WhatsApp" : "WhatsApp Admisión"}
                              </a>
                            </Button>
                          )}
                          {hasPendingNextMonth && (
                            <Button
                              size="sm"
                              className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary shadow-sm cursor-pointer"
                              onClick={() =>
                                handleOpenInstallmentModal(
                                  payment,
                                  paidInstallments + 1,
                                  totalInstallments
                                )
                              }
                            >
                              <PlusCircle className="h-4 w-4" />
                              Pagar Mensualidad {paidInstallments + 1} (S/ {formatMoney(payment.amount)})
                            </Button>
                          )}
                          {!culqiReviewPending && payment.status === "REJECTED" && paidInstallments > 0 && (
                            <Button
                              size="sm"
                              className="gap-1.5 cursor-pointer"
                              onClick={() =>
                                handleOpenInstallmentModal(
                                  payment,
                                  currentInstallment,
                                  totalInstallments
                                )
                              }
                            >
                              <RotateCcw className="h-4 w-4" />
                              Reintentar Mensualidad {currentInstallment}
                            </Button>
                          )}
                          {!culqiReviewPending && payment.status === "REJECTED" && paidInstallments === 0 && cohort && (
                            <Link href={`/dashboard/checkout?cohortId=${cohort.id}`}>
                              <Button size="sm" className="gap-1.5">
                                <RotateCcw className="h-4 w-4" />
                                Reintentar pago
                              </Button>
                            </Link>
                          )}
                        </div>
                      </div>

                      {/* Cronograma visual de Mensualidades */}
                      {totalInstallments > 1 && (
                        <div className="rounded-xl border border-border/60 bg-muted/25 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                              <CalendarDays className="h-3.5 w-3.5 text-primary" />
                              Cronograma de Mensualidades ({paidInstallments} de {totalInstallments} pagadas)
                            </p>

                          </div>

                          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                            {Array.from({ length: totalInstallments }, (_, idx) => {
                              const monthNum = idx + 1;
                              const historyRecord = historyItems.find(
                                (item) => Number(item?.installmentNumber) === monthNum
                              );
                              const isPaid = monthNum <= paidInstallments;
                              const isCurrentPending =
                                monthNum === currentInstallment && payment.status === "PENDING";
                              const isCurrentRejected =
                                monthNum === currentInstallment && payment.status === "REJECTED";
                              const isNextToPay =
                                monthNum === paidInstallments + 1 && hasPendingNextMonth;

                              const historicalVoucher =
                                historyRecord?.voucherUrl ||
                                (monthNum === currentInstallment ? payment.voucherUrl : null);

                              return (
                                <div
                                  key={monthNum}
                                  className={`flex flex-col justify-between rounded-lg border p-2.5 text-xs transition ${
                                    isPaid
                                      ? "border-success-foreground/25 bg-success"
                                      : isCurrentPending
                                      ? "border-warning-foreground/25 bg-warning"
                                      : isCurrentRejected
                                      ? "border-[var(--error-text)]/25 bg-[var(--error-surface)]"
                                      : isNextToPay
                                      ? "border-primary/40 bg-primary/10"
                                      : "border-border/60 bg-background/60 opacity-75"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold text-foreground">
                                      Mensualidad {monthNum}
                                    </span>
                                    <span className="font-mono font-bold text-foreground">
                                      S/ {formatMoney(historyRecord?.amount || payment.amount)}
                                    </span>
                                  </div>

                                  <div className="mt-1.5 flex items-center justify-between gap-1">
                                    {isPaid ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-success-foreground">
                                        <CheckCircle2 className="h-3 w-3" /> Pagada
                                      </span>
                                    ) : isCurrentPending ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-warning-foreground">
                                        <Clock3 className="h-3 w-3" />
                                        {statusLabel}
                                      </span>
                                    ) : isCurrentRejected ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--error-text)]">
                                        <XCircle className="h-3 w-3" /> Observada
                                      </span>
                                    ) : isNextToPay ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleOpenInstallmentModal(
                                            payment,
                                            monthNum,
                                            totalInstallments
                                          )
                                        }
                                        className="inline-flex items-center gap-1 font-bold text-primary underline hover:text-primary cursor-pointer"
                                      >
                                        <PlusCircle className="h-3 w-3" /> Pagar ahora
                                      </button>
                                    ) : (
                                      <span className="text-muted-foreground">Programada</span>
                                    )}

                                    <div className="flex items-center gap-2">
                                      {isPaid && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDownloadReceipt(payment, monthNum)
                                          }
                                          className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                                          title="Descargar constancia PDF de esta mensualidad"
                                        >
                                          Constancia PDF
                                        </button>
                                      )}
                                      {historicalVoucher && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setVoucherImageError(false);
                                            setPreviewVoucher({
                                              payment,
                                              url: voucherUrl(historicalVoucher),
                                              label: `Mensualidad ${monthNum} de ${totalInstallments}`,
                                            });
                                          }}
                                          className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                                        >
                                          Voucher
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </CardContent>
                    {culqiReviewPending && <p className="rounded-lg border border-warning-foreground/20 bg-warning p-3 text-sm text-warning-foreground">
                      Admisión está revisando este cobro. Si necesitas ayuda, indica tu número de operación a{" "}
                      <Link href="/dashboard/support" className="font-semibold underline">Soporte</Link>.
                    </p>}
                    {!culqiReviewPending && payment.status === "REJECTED" && payment.rejectionReason && (
                      <div className="border-t border-[var(--error-text)]/20 bg-[var(--error-surface)] px-5 py-3 text-sm text-[var(--error-text)]">
                        <strong>Motivo:</strong> {payment.rejectionReason}
                      </div>
                    )}
                  </Card>
                );
              })}
              <TablePagination page={studentPage} pageSize={pageSize} total={studentTotal} onPageChange={setStudentPage} />
            </div>
          )}
        </div>
      )}

      {/* Modal para habilitar y pagar la siguiente mensualidad */}
      {installmentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="installment-modal-title"
        >
          <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => {
                if (!submittingInstallment) setInstallmentModal(null);
              }}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>

            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                <CalendarDays className="h-3.5 w-3.5" />
                Mensualidad {installmentModal.nextNumber} de {installmentModal.total}
              </span>
              <h2 id="installment-modal-title" className="mt-2 text-xl font-bold text-foreground">
                {installmentModal.enabled ? "Mensualidad habilitada, comprobante pendiente" : "Registrar pago de mensualidad"}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                Curso:{" "}
                <strong className="text-foreground">
                  {installmentModal.payment.enrollment?.cohort?.course?.name ||
                    installmentModal.payment.enrollment?.cohort?.name ||
                    "Programa"}
                </strong>{" "}
                · Monto de la cuota:{" "}
                <strong className="text-primary font-mono">
                  S/ {formatMoney(installmentModal.payment.amount)}
                </strong>
              </p>
            </div>

            <form onSubmit={handleSubmitNextInstallment} className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  1. Elige tu método de pago
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(walletsAvailable && installmentModal.payment.enrollment?.cohort?.id
                    ? (["YAPE_ONLINE", ...(Number(installmentModal.payment.amount) >= 6 && Number(installmentModal.payment.amount) <= 500 ? ["PLIN_QR"] as const : []), "YAPE", "PLIN", "EFECTIVO"] as const)
                    : (["YAPE", "PLIN", "EFECTIVO"] as const)).map((methodKey) => {
                    const active = installmentMethod === methodKey;
                    return (
                      <button
                        key={methodKey}
                        type="button"
                        disabled={installmentModal.enabled || submittingInstallment}
                        onClick={() => { setInstallmentMethod(methodKey); setInstallmentFile(null); }}
                        className={`flex flex-col items-center justify-center rounded-xl border p-3 text-xs font-bold transition cursor-pointer ${
                          active
                            ? "border-primary bg-primary/10 text-primary shadow-sm"
                            : "border-border/70 bg-background text-muted-foreground hover:bg-muted/40"
                        }`}
                      >
                        <span>{METHOD_LABELS[methodKey]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isCulqiWallet(installmentMethod) && (
                <div className="space-y-2 rounded-xl border border-border/60 bg-muted/30 p-3.5 text-sm">
                  {installmentMethod === "EFECTIVO" ? <p className="text-muted-foreground">Coordina el pago en efectivo con Admisión.</p> : (
                    <TransferAccountDetails method={installmentMethod} account={installmentMethod === "YAPE" ? paymentInstructions?.yape : paymentInstructions?.plin} />
                  )}
                  {settings?.whatsappNumber && <p className="text-muted-foreground">WhatsApp de Admisión <strong className="font-medium text-foreground">{settings.whatsappNumber}</strong></p>}
                  {settings?.supportEmail && <p className="break-words text-muted-foreground">Correo de Admisión <a className="font-medium text-primary underline" href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a></p>}
                </div>
              )}

              {!isCulqiWallet(installmentMethod) && <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                  2. Adjunta tu comprobante / voucher (opcional ahora, o súbelo luego)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  disabled={submittingInstallment}
                  onChange={(e) => setInstallmentFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
                />
                {installmentFile && (
                  <p className="text-xs font-semibold text-success-foreground">
                    Archivo listo: {installmentFile.name}
                  </p>
                )}
              </div>}

              {installmentError && <p role="alert" className="text-sm text-destructive">{installmentError}</p>}
              <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingInstallment}
                  onClick={() => setInstallmentModal(null)}
                >
                  {installmentModal.enabled ? "Subir más tarde" : "Cancelar"}
                </Button>
                <Button type="submit" disabled={submittingInstallment || (installmentModal.enabled && !installmentFile)} className="gap-1.5">
                  {submittingInstallment ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {isCulqiWallet(installmentMethod) ? "Continuar a Culqi" : installmentModal.enabled ? "Reintentar carga" : installmentFile
                    ? `Registrar y enviar voucher (Mes ${installmentModal.nextNumber})`
                    : `Habilitar Mensualidad ${installmentModal.nextNumber}`}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de previsualización de comprobante */}
      {previewVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 overflow-y-auto animate-in fade-in">
          <div className="relative bg-card border border-border rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => setPreviewVoucher(null)}
              className="absolute right-4 top-4 text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="border-b border-border/60 pb-3">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <FileImage className="h-5 w-5 text-primary" />
                Mi Comprobante — {METHOD_LABELS[previewVoucher.payment.method] || previewVoucher.payment.method}
                {previewVoucher.label && (
                  <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary">
                    {previewVoucher.label}
                  </span>
                )}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Operación: <strong className="font-mono text-foreground">{previewVoucher.payment.operationNumber || `ORD-${previewVoucher.payment.id.slice(0, 8).toUpperCase()}`}</strong> · Monto: <strong className="text-primary">S/ {formatMoney(previewVoucher.payment.amount)}</strong>
              </p>
            </div>
            <div className="bg-muted/30 border border-border/50 rounded-xl overflow-hidden flex items-center justify-center min-h-[260px] max-h-[60vh]">
              {(previewVoucher.payment.voucherUrl?.toLowerCase().endsWith(".pdf") || /\.pdf($|\?)/i.test(previewVoucher.url)) ? (
                <VoucherPdfPreview key={previewVoucher.url} reference={previewVoucher.payment.voucherUrl ?? previewVoucher.url} />
              ) : voucherImageError ? (
                <div className="p-8 text-center text-muted-foreground">
                  <p className="text-sm font-medium mb-1">No se pudo previsualizar la imagen</p>
                  <p className="text-xs">Usa el enlace inferior para abrir el archivo original.</p>
                </div>
              ) : (
                <Image
                  unoptimized
                  width={900}
                  height={900}
                  src={previewVoucher.url}
                  alt="Comprobante de pago"
                  className="max-h-[55vh] w-auto object-contain rounded-lg"
                  onError={() => setVoucherImageError(true)}
                />
              )}
            </div>
            <div className="flex justify-between items-center pt-2">
              <a
                href={previewVoucher.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Abrir archivo original
              </a>
              <Button variant="outline" size="sm" onClick={() => setPreviewVoucher(null)}>
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
