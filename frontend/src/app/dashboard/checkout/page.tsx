"use client";

import { useCallback, useState, useEffect, useEffectEvent, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { ApiError, fetchApi, getErrorMessage } from "@/lib/api";
import { fetchCatalogApi } from "@/lib/catalog-cache";
import {
  Loader2,
  Clock3,
  CalendarDays,
  Users,
  UserRound,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Phone,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import type { Cohort, PaymentInstructions, PlatformSettings } from "@/types/domain";
import { formatMoney, getCohortPricing } from "@/lib/money";
import { getAnalyticsSessionId, trackConversion } from "@/lib/analytics";
import { formatCourseDate } from "@/lib/course-date";
import { cohortModalityLabel } from "@/lib/cohort-modality";
import { ProgramEditionSummary } from "@/components/program-edition-summary";
import { admissionsWhatsAppNumber } from "@/lib/admissions-whatsapp";
import { useAuth } from "@/components/auth-provider";
import { PaymentLogo, type PaymentMethod } from "@/components/payment-logo";
import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { CulqiPaymentPanel } from "@/components/culqi-payment-panel";
import { CULQI_WALLET_LABELS, isCulqiWallet, type CulqiWalletMethod } from "@/lib/culqi-wallets";
import { ReservationDeadline, reservationExpired } from "@/components/payments/reservation-deadline";
import { TransferAccountDetails } from "@/components/payments/transfer-account";
import { useSessionClock } from "@/lib/class-sessions";

type CheckoutMethod = PaymentMethod | CulqiWalletMethod;

interface CheckoutOption {
  id: CheckoutMethod;
  title: string;
  subtitle: string;
}

const TRANSFER_OPTIONS: CheckoutOption[] = [
  {
    id: "YAPE",
    title: "Yape",
    subtitle: "Transfiere desde tu app y adjunta el comprobante.",
  },
  {
    id: "PLIN",
    title: "Plin",
    subtitle: "Transfiere desde tu app y adjunta el comprobante.",
  },
];
const CULQI_OPTIONS: CheckoutOption[] = [
  { id: "YAPE_ONLINE", title: CULQI_WALLET_LABELS.YAPE_ONLINE, subtitle: "Autoriza el pago con el código de tu app Yape." },
  { id: "PLIN_QR", title: CULQI_WALLET_LABELS.PLIN_QR, subtitle: "Escanea el QR desde Plin o una billetera compatible." },
];
const CASH_OPTION: CheckoutOption = {
  id: "EFECTIVO",
  title: "Efectivo",
  subtitle: "Reserva tu vacante y coordina el pago con Admisión.",
};

function PaymentMethodGroup({ title, options, selected, onSelect }: { title: string; options: CheckoutOption[]; selected: CheckoutMethod; onSelect: (method: CheckoutMethod) => void }) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-semibold text-foreground">{title}</legend>
      {options.map((option) => (
        <label key={option.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${selected === option.id ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/40"}`}>
          <input type="radio" name="checkout-method" className="size-4 shrink-0 accent-primary" checked={selected === option.id} onChange={() => onSelect(option.id)} />
          <span className="flex size-9 shrink-0 items-center justify-center">
            <PaymentLogo method={option.id === "YAPE_ONLINE" ? "YAPE" : option.id === "PLIN_QR" ? "PLIN" : option.id} />
          </span>
          <span className="grid min-w-0 gap-0.5">
            <span className="text-sm font-semibold text-foreground">{option.title}</span>
            <span className="text-xs leading-5 text-muted-foreground">{option.subtitle}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

interface CheckoutState {
  step: "select-method" | "processing" | "online" | "upload-voucher" | "success" | "pending" | "error";
  enrollmentId?: string;
  paymentId?: string;
  orderId?: string;
  operationNumber?: string;
  errorMessage?: string;
  expiresAt?: string | null;
  amount?: number;
  installments?: number;
  installmentNumber?: number;
  paidInstallments?: number;
  method?: CheckoutMethod | "TARJETA";
  enrollmentStatus?: string;
}

interface CheckoutReservation {
  paymentId: string;
  method: CheckoutMethod | "TARJETA";
  amount: string | number;
  totalInstallments: number;
  paidInstallments?: number;
  voucherUploaded: boolean;
  expiresAt: string | null;
  operationNumber: string;
}

function CheckoutProgress({ step, hasAccess = false }: { step: CheckoutState["step"]; hasAccess?: boolean }) {
  const current = step === "select-method" ? 1 : step === "success" && hasAccess ? 3 : 2;
  const labels = ["Reserva", "Pago", "Acceso al aula"];

  return (
    <nav aria-label="Progreso de inscripción" className="rounded-xl border border-border/60 bg-card p-3">
      <ol className="grid grid-cols-3 gap-2">
        {labels.map((label, index) => {
          const number = index + 1;
          const complete = number < current;
          const active = number === current;
          return (
            <li key={label} className="flex min-w-0 flex-col items-center gap-1 text-center sm:flex-row sm:justify-center sm:gap-2">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  complete || active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                }`}
                aria-current={active ? "step" : undefined}
              >
                {complete ? "✓" : number}
              </div>
              <span className={`text-xs font-medium sm:text-sm ${active ? "text-foreground" : "text-muted-foreground"}`}>
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function EnrollmentSummary({ cohort, finalPrice, installmentNumber = 1, operationNumber, paymentStatus }: { cohort: Cohort; finalPrice: number; installmentNumber?: number; operationNumber?: string; paymentStatus?: string }) {
  const teacher = cohort.teachers?.[0];
  const capacity = cohort.maxCapacity || cohort.maxStudents;
  const enrolled = cohort.enrolledCount ?? cohort.enrollmentCount ?? 0;
  const availableSeats = capacity ? Math.max(capacity - enrolled, 0) : null;
  const seatLabel = paymentStatus === "PENDING"
    ? "Tu cupo está reservado"
    : availableSeats === null ? "Cupos limitados" : `${availableSeats} cupos disponibles`;
  const installments = Math.max(1, Number(cohort.installments || 1));

  return (
    <div className="rounded-xl border border-border/60 bg-muted/30 p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Tu selección</p>
        {installments > 1 && (
          <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
            Pago mensual ({installments} cuotas)
          </span>
        )}
      </div>
      <p className="mt-1 font-bold text-foreground">{cohort.course?.name}</p>
      <p className="text-sm text-muted-foreground">Edición: {cohort.name}</p>
      <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
        <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" />Inicio: {formatCourseDate(cohort.startDate)}</span>
        <span className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" />Fin: {formatCourseDate(cohort.endDate)}</span>
        <span className="flex items-center gap-2"><UserRound className="h-4 w-4 text-primary" />{teacher ? `${teacher.firstName} ${teacher.lastName}` : "Equipo académico"}</span>
        <span className="flex items-center gap-2"><Users className="h-4 w-4 text-primary" />{seatLabel}</span>
        <span className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" />{cohortModalityLabel(cohort.modality)} · {cohort.schedule || "Horario por confirmar"}</span>
        {operationNumber && <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" />Operación: {operationNumber}</span>}
        {paymentStatus && <span className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" />Estado: {paymentStatus === "COMPLETED" ? "Aprobado" : "Pendiente de validación"}</span>}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
        <span className="text-sm text-muted-foreground">
          {installments > 1 ? `Cuota ${installmentNumber} de ${installments}` : finalPrice > 0 ? "Pago único" : "Inscripción gratuita"}
        </span>
        <div className="text-right">
          <span className="text-xl font-extrabold text-primary">S/ {formatMoney(finalPrice)}</span>
          {installments > installmentNumber && (
            <p className="text-[11px] text-muted-foreground">
              Cuotas restantes en «Mis Pagos»
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cohortId = searchParams.get("cohortId");
  const { user, refreshUser } = useAuth();

  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [paymentInstructions, setPaymentInstructions] = useState<PaymentInstructions | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [checkoutState, setCheckoutState] = useState<CheckoutState>({ step: "select-method" });
  const [selectedMethod, setSelectedMethod] = useState<CheckoutMethod>("YAPE");
  const [culqiPublicKey, setCulqiPublicKey] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState("");
  const phoneInput = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [voucherFile, setVoucherFile] = useState<File | null>(null);
  const [voucherError, setVoucherError] = useState("");
  const [uploadingVoucher, setUploadingVoucher] = useState(false);
  const [voucherUploaded, setVoucherUploaded] = useState(false);
  const now = useSessionClock();
  const expiresAt = (checkoutState.paidInstallments ?? 0) === 0 ? checkoutState.expiresAt : null;
  const expired = reservationExpired(expiresAt, now);
  const onCulqiComplete = useCallback((enrollmentStatus: string) => {
    setCheckoutState((previous) => ({ ...previous, step: "success", enrollmentStatus }));
  }, []);

  const checkoutPhone = contactPhone ?? user?.phone ?? "";

  useEffect(() => {
    document.getElementById("campus-content")?.scrollTo({ top: 0 });
  }, [checkoutState.step]);

  const loadCohort = async (id: string, signal: AbortSignal) => {
    setLoading(true);
    setLoadError("");
    try {
      const key = encodeURIComponent(id);
      const [found, publicSettings, result, options, instructions] = await Promise.all([
        fetchApi(`/academic/public/cohorts/${key}`, { signal }).catch((err: unknown) => {
          if (err instanceof ApiError && err.status === 404) return null;
          throw err;
        }) as Promise<Cohort | null>,
        fetchCatalogApi<PlatformSettings>("/settings/public", "settings").catch(() => null),
        fetchApi(`/payments/checkout/${key}`, { signal }) as Promise<{ reservation: CheckoutReservation | null }>,
        fetchApi("/payments/checkout-options", { signal }).catch(() => null) as Promise<{ culqiPublicKey: string | null } | null>,
        fetchApi("/settings/payment-instructions", { signal }).catch(() => null) as Promise<PaymentInstructions | null>,
      ]);
      if (signal.aborted) return;
      if (publicSettings) setSettings(publicSettings);
      setPaymentInstructions(instructions);
      setCohort(found);
      setCulqiPublicKey(options?.culqiPublicKey ?? null);
      const reservation = result.reservation;
      setSelectedMethod(reservation && reservation.method !== "TARJETA" ? reservation.method : options?.culqiPublicKey && found && getCohortPricing(found).finalPrice > 0 ? "YAPE_ONLINE" : "YAPE");
      setVoucherUploaded(Boolean(reservation?.voucherUploaded));
      setVoucherFile(null);
      setVoucherError("");
      if (reservation) {
        setCheckoutState({
          step: isCulqiWallet(reservation.method) ? "online" : "pending",
          paymentId: reservation.paymentId,
          operationNumber: reservation.operationNumber,
          expiresAt: reservation.expiresAt,
          amount: Number(reservation.amount),
          installments: reservation.totalInstallments,
          installmentNumber: (reservation.paidInstallments ?? 0) + 1,
          paidInstallments: reservation.paidInstallments,
          method: reservation.method,
        });
      } else {
        setCheckoutState({ step: "select-method" });
        if (found) trackConversion("CHECKOUT_STARTED", { cohortId: found.id, metadata: { source: "checkout_page" } });
      }
    } catch (err) {
      if (!signal.aborted) setLoadError(getErrorMessage(err, "No pudimos consultar tu reserva."));
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };

  // ─── Cargar datos de la cohorte ───────────────────────────────────────
  const loadCohortEffect = useEffectEvent(loadCohort);

  useEffect(() => {
    if (!cohortId) {
      router.push("/dashboard/catalog");
      return;
    }
    const controller = new AbortController();
    void loadCohortEffect(cohortId, controller.signal);
    return () => controller.abort();
  }, [cohortId, loadAttempt, router]);

  // ─── Paso 1: Crear enrollment + payment en backend ────────────────────
  const handleContinue = async () => {
    if (!selectedMethod || !cohort) return;
    const method = selectedMethod;
    const cleanPhone = checkoutPhone.trim().replace(/[\s()-]/g, "");
    const needsPhone = method === "EFECTIVO" && (checkoutState.amount ?? getCohortPricing(cohort).finalPrice) > 0;
    if (needsPhone && !/^\+?\d{8,15}$/.test(cleanPhone)) {
      setPhoneError("Ingresa un número de celular válido para coordinar el pago.");
      phoneInput.current?.focus();
      return;
    }
    setPhoneError("");
    setIsProcessing(true);

    try {
      if ((needsPhone || isCulqiWallet(method)) && contactPhone !== null && cleanPhone && cleanPhone !== (user?.phone || "")) {
        try {
          await fetchApi("/users/me", {
            method: "PATCH",
            body: JSON.stringify({ phone: cleanPhone }),
          });
          void refreshUser().catch(() => null);
        } catch (error) {
          setPhoneError(getErrorMessage(error, "No pudimos guardar tu celular. Inténtalo de nuevo."));
          phoneInput.current?.focus();
          return;
        }
      }

      trackConversion("PAYMENT_METHOD_SELECTED", { cohortId: cohort.id, metadata: { method } });
      const continuation = checkoutState.paymentId && (checkoutState.paidInstallments ?? 0) > 0;
      const response = await fetchApi(continuation
        ? `/payments/${checkoutState.paymentId}/next-installment`
        : "/payments/checkout", {
        method: "POST",
        body: JSON.stringify(continuation ? { method } : {
          cohortId,
          method,
          analyticsSessionId: getAnalyticsSessionId(),
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const data = continuation
        ? { payment: response, enrollment: response.enrollment, operationNumber: response.operationNumber }
        : response;

      // Si es gratis, ir directo a éxito
      if (!data.payment) {
        setCheckoutState({ step: "success", enrollmentStatus: data.enrollment?.status });
        return;
      }

      const paymentId = data.payment.id;
      const enrollmentId = data.enrollment.id;
      const operationNum = data.operationNumber || `ORD-${paymentId.slice(0, 8).toUpperCase()}`;

      setCheckoutState(prev => ({
        ...prev,
        step: data.payment.status === "COMPLETED" ? "success" : isCulqiWallet(data.payment.method) ? "online" : method === "YAPE" || method === "PLIN" ? "upload-voucher" : "pending",
        paymentId,
        enrollmentId,
        enrollmentStatus: data.enrollment.status,
        operationNumber: operationNum,
        expiresAt: data.enrollment.reservationExpiresAt,
        amount: data.payment.amount == null ? undefined : Number(data.payment.amount),
        installments: data.payment.totalInstallments,
        installmentNumber: data.payment.installmentNumber ?? (prev.paidInstallments ?? 0) + 1,
        paidInstallments: data.payment.paidInstallments,
        method: data.payment.method ?? method,
      }));
    } catch (err: unknown) {
      trackConversion("CHECKOUT_FAILED", { cohortId: cohortId || undefined, metadata: { stage: "create_checkout", method } });
      setCheckoutState((previous) => ({
        ...previous,
        step: "error",
        errorMessage: getErrorMessage(err, "Error al procesar. Es posible que ya estés matriculado."),
      }));
    } finally {
      setIsProcessing(false);
    }
  };

  // ─── Subir voucher ────────────────────────────────────────────────────
  const handleUploadVoucher = async () => {
    if (!voucherFile || !checkoutState.paymentId || reservationExpired(expiresAt, Date.now())) return;

    setVoucherError("");
    setUploadingVoucher(true);
    try {
      const formData = new FormData();
      formData.append("file", voucherFile);

      await fetchApi(`/payments/${checkoutState.paymentId}/voucher`, {
        method: "POST",
        body: formData,
      });

      setVoucherUploaded(true);
      setCheckoutState(prev => ({ ...prev, step: "pending" }));
    } catch (err: unknown) {
      setVoucherError(getErrorMessage(err, "No se pudo subir el comprobante. Intenta de nuevo."));
    } finally {
      setUploadingVoucher(false);
    }
  };

  // ─── Loading ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div role="status" aria-label="Cargando inscripción" aria-busy="true" className="mx-auto grid min-h-[60dvh] max-w-4xl gap-6 py-4 md:grid-cols-[1.2fr_0.8fr]">
        <span className="sr-only">Cargando opciones de matrícula…</span>
        <div aria-hidden="true" className="space-y-4 rounded-2xl border border-border bg-card p-6">
          <div className="shimmer-loading h-6 w-2/3 rounded-md" />
          <div className="shimmer-loading h-4 w-1/2 rounded-md" />
          <div className="shimmer-loading h-32 rounded-xl" />
          <div className="shimmer-loading h-12 rounded-xl" />
        </div>
        <div aria-hidden="true" className="space-y-3 rounded-2xl border border-border bg-card p-6">
          <div className="shimmer-loading h-5 w-1/2 rounded-md" />
          <div className="shimmer-loading h-20 rounded-xl" />
          <div className="shimmer-loading h-10 rounded-xl" />
        </div>
      </div>
    );
  }

  const paymentLink = checkoutState.paymentId
    ? `/dashboard/my-payments?paymentId=${encodeURIComponent(checkoutState.paymentId)}`
    : "/dashboard/my-payments";
  const capacity = cohort?.maxCapacity ?? cohort?.maxStudents;
  const occupied = cohort?.enrolledCount ?? cohort?.enrollmentCount ?? 0;
  const soldOut = capacity !== undefined && occupied >= capacity;

  if (loadError || !cohort || (soldOut && !checkoutState.paymentId && checkoutState.step === "select-method")) {
    let title = "Edición no disponible";
    let message = "Esta edición ya no está disponible para matrícula.";
    if (loadError) {
      title = "No pudimos cargar el pago";
      message = loadError;
    } else if (checkoutState.paymentId) {
      title = "Tu reserva está registrada";
      message = "Puedes continuar desde Mis Pagos.";
    } else if (soldOut) {
      title = "Cupos agotados";
      message = "Esta edición ya no tiene cupos disponibles.";
    }
    return (
      <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-muted-foreground">{message}</p>
        <div className="flex flex-wrap gap-3">
          {loadError && <Button onClick={() => setLoadAttempt(attempt => attempt + 1)}>Reintentar</Button>}
          <Button asChild variant="outline"><Link href={paymentLink}>Ver Mis Pagos</Link></Button>
          <Button asChild variant="ghost"><Link href="/dashboard/catalog">Volver al catálogo</Link></Button>
        </div>
      </div>
    );
  }

  const finalPrice = checkoutState.amount ?? getCohortPricing(cohort).finalPrice;
  const summaryCohort = checkoutState.installments ? { ...cohort, installments: checkoutState.installments } : cohort;
  const installments = Math.max(1, summaryCohort.installments ?? 1);
  const installmentNumber = Math.min(installments, checkoutState.installmentNumber ?? 1);
  const paymentMethod = checkoutState.method ?? selectedMethod;
  const onlineOptions = culqiPublicKey && finalPrice > 0
    ? CULQI_OPTIONS.filter((option) => option.id !== "PLIN_QR" || (finalPrice >= 6 && finalPrice <= 500))
    : [];
  const cleanWhatsapp = admissionsWhatsAppNumber(settings?.whatsappNumber);
  const whatsappMessage = encodeURIComponent(
    `Hola, soy ${user?.firstName || ""} ${user?.lastName || ""} (${user?.email || ""}). He registrado mi solicitud de matrícula ${checkoutState.operationNumber || ""} para el curso "${cohort.course?.name}" (${cohort.name}) por S/ ${finalPrice.toFixed(2)} mediante ${paymentMethod}. Quisiera coordinar la validación de mi inscripción.`
  );
  const whatsappHref = cleanWhatsapp ? `https://wa.me/${cleanWhatsapp}?text=${whatsappMessage}` : null;
  const admissionsHref = whatsappHref ?? (settings?.supportEmail ? `mailto:${settings.supportEmail}` : null);
  const cashPayment = paymentMethod === "EFECTIVO";
  const transferMethod = paymentMethod === "YAPE" || paymentMethod === "PLIN" ? paymentMethod : null;
  const transferAccount = transferMethod === "YAPE" ? paymentInstructions?.yape : paymentInstructions?.plin;

  if (checkoutState.step === "online" && checkoutState.paymentId && isCulqiWallet(paymentMethod)) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <CheckoutProgress step={checkoutState.step} />
        <EnrollmentSummary cohort={summaryCohort} finalPrice={finalPrice} installmentNumber={installmentNumber} operationNumber={checkoutState.operationNumber} paymentStatus="PENDING" />
        <ReservationDeadline expiresAt={expiresAt} now={now} />
        <CulqiPaymentPanel
          key={checkoutState.paymentId + paymentMethod}
          paymentId={checkoutState.paymentId}
          amount={finalPrice}
          method={paymentMethod}
          publicKey={culqiPublicKey}
          email={user?.email || ""}
          phone={checkoutPhone}
          paymentHref={paymentLink}
          onCompleted={onCulqiComplete}
          onChangeMethod={() => setCheckoutState((previous) => ({ ...previous, step: "select-method" }))}
        />
      </div>
    );
  }

  // ─── Vista: Éxito ─────────────────────────────────────────────────────
  if (checkoutState.step === "success") {
    const hasAccess = checkoutState.enrollmentStatus === "ACTIVE" || checkoutState.enrollmentStatus === "COMPLETED";
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center">
        <div className="bg-card p-4 sm:p-8 rounded-3xl shadow-xl border border-border max-w-xl w-full">
          <div className="w-24 h-24 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-full flex items-center justify-center mx-auto mb-8">
            <CheckCircle2 className="w-12 h-12" />
          </div>
          <h1 className="text-3xl font-extrabold text-foreground mb-4">{hasAccess ? "¡Tu matrícula está lista!" : "Pago confirmado"}</h1>
          <p className="text-lg text-muted-foreground mb-8">
            {hasAccess ? "Ya puedes entrar al aula y revisar cómo prepararte para tu primera clase." : "Consulta en Mis Pagos el estado del acceso al aula."}
          </p>
          <div className="mb-4"><CheckoutProgress step={checkoutState.step} hasAccess={hasAccess} /></div>
          <EnrollmentSummary cohort={summaryCohort} finalPrice={finalPrice} installmentNumber={installmentNumber} operationNumber={checkoutState.operationNumber} paymentStatus={finalPrice > 0 ? "COMPLETED" : undefined} />
          <div className="flex flex-col sm:flex-row gap-4 justify-center mt-6">
            <Button asChild size="lg" className="h-14 rounded-xl px-6 text-base font-semibold">
              <Link href={hasAccess ? `/dashboard/my-courses/${encodeURIComponent(cohort.id)}#primera-clase` : paymentLink}>{hasAccess ? "Entrar al aula" : "Ver estado de mi matrícula"}</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Vista: Pendiente (voucher subido o reserva en efectivo) ──────────
  if (checkoutState.step === "pending" || (checkoutState.step === "upload-voucher" && expired)) {
    const canUpload = !expired && checkoutState.paymentId && (cashPayment || transferMethod);
    const coordinateFirst = !expired && !voucherUploaded && cashPayment && admissionsHref;
    const uploadFirst = canUpload && !voucherUploaded && transferMethod;
    const checkAvailability = expired && !voucherUploaded;
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center py-4 sm:py-8">
        <div className="bg-card p-4 sm:p-8 rounded-3xl shadow-xl border border-border max-w-2xl w-full space-y-5">
          <div className="w-20 h-20 bg-[var(--warning)] text-[var(--warning-foreground)] rounded-full flex items-center justify-center mx-auto">
            <Clock3 className="w-10 h-10" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--warning)] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--warning-foreground)] mb-3">
              Reserva {checkoutState.operationNumber}
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground">
              {expired ? "Tu reserva venció" : voucherUploaded ? "¡Comprobante enviado a Admisión!" : "¡Reserva de matrícula registrada!"}
            </h1>
            <p className="text-base text-muted-foreground mt-2 max-w-lg mx-auto">
              {expired ? (voucherUploaded ? "Si ya pagaste, consulta esta operación con Admisión antes de volver a pagar." : "Consulta si aún queda un cupo para iniciar una nueva reserva.") : voucherUploaded
                ? "Admisión revisará tu comprobante. Cuando valide el pago, podrás entrar al aula."
                : cashPayment
                  ? (whatsappHref ? "Abre WhatsApp para coordinar el pago en efectivo con Admisión." : "Admisión te contactará para coordinar el pago en efectivo.")
                  : "Consulta los datos de transferencia y adjunta el comprobante cuando realices el pago."}
            </p>
            <div className="mt-3"><ReservationDeadline expiresAt={expiresAt} now={now} /></div>
          </div>

          <CheckoutProgress step={checkoutState.step} />
          <div className="grid gap-2 sm:justify-center">
            {coordinateFirst ? (
              <Button asChild size="lg" className="min-h-12 whitespace-normal rounded-xl">
                <a href={admissionsHref} target={whatsappHref ? "_blank" : undefined} rel={whatsappHref ? "noreferrer" : undefined}>
                  {whatsappHref && <WhatsAppLogo className="size-5 shrink-0 rounded-full bg-white p-0.5" />}
                  {whatsappHref ? "Coordinar por WhatsApp" : "Contactar a Admisión"}
                </a>
              </Button>
            ) : uploadFirst ? (
              <Button size="lg" className="min-h-12 whitespace-normal rounded-xl" onClick={() => setCheckoutState((prev) => ({ ...prev, step: "upload-voucher" }))}>Ver datos de pago y adjuntar comprobante</Button>
            ) : checkAvailability ? (
              <Button onClick={() => setLoadAttempt(attempt => attempt + 1)}>Consultar disponibilidad</Button>
            ) : (
              <Button asChild size="lg" className="min-h-12 whitespace-normal rounded-xl"><Link href={paymentLink}>Ver estado de mi matrícula</Link></Button>
            )}
            <div className="flex flex-wrap justify-center gap-1">
              {(coordinateFirst || uploadFirst || checkAvailability) && <Button asChild variant="ghost"><Link href={paymentLink}>Ver estado de mi matrícula</Link></Button>}
              {canUpload && !uploadFirst && <Button variant="ghost" onClick={() => setCheckoutState((prev) => ({ ...prev, step: "upload-voucher" }))}>{voucherUploaded ? "Actualizar comprobante" : "Adjuntar comprobante"}</Button>}
              {admissionsHref && !coordinateFirst && <Button asChild variant="ghost"><a href={admissionsHref} target={whatsappHref ? "_blank" : undefined} rel={whatsappHref ? "noreferrer" : undefined}>Contactar a Admisión</a></Button>}
            </div>
          </div>
          <EnrollmentSummary cohort={summaryCohort} finalPrice={finalPrice} installmentNumber={installmentNumber} operationNumber={checkoutState.operationNumber} paymentStatus="PENDING" />
          <Button asChild variant="ghost"><Link href="/dashboard/catalog"><ArrowLeft className="size-4" aria-hidden="true" /> Volver al catálogo</Link></Button>
        </div>
      </div>
    );
  }

  // ─── Vista: Error ─────────────────────────────────────────────────────
  if (checkoutState.step === "error") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70dvh] text-center px-4">
        <div className="bg-card p-12 rounded-3xl shadow-xl border border-border max-w-xl w-full">
          <div className="w-24 h-24 bg-[var(--error-surface)] text-[var(--error-text)] rounded-full flex items-center justify-center mx-auto mb-8">
            <AlertCircle className="w-12 h-12" />
          </div>
          <h1 className="text-4xl font-extrabold text-foreground mb-4">Error en el Pago</h1>
          <p className="text-lg text-muted-foreground mb-8">
            {checkoutState.errorMessage || "Ocurrió un error al procesar tu pago. Intenta nuevamente."}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button
              size="lg"
              className="rounded-full h-14 px-8 font-semibold text-lg"
              onClick={() => setCheckoutState(previous => ({ ...previous, step: previous.paymentId ? "upload-voucher" : "select-method" }))}
            >
              Intentar de nuevo
            </Button>
            <Link href="/dashboard/catalog">
              <Button size="lg" variant="outline" className="rounded-full h-14 px-8 font-semibold text-lg">
                <ArrowLeft className="mr-2 w-5 h-5" /> Volver al Catálogo
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ─── Vista: Processing ────────────────────────────────────────────────
  if (checkoutState.step === "processing") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
        <div className="bg-card p-12 rounded-3xl shadow-xl border border-border max-w-xl w-full">
          <Loader2 className="w-16 h-16 animate-spin text-primary mx-auto mb-8" />
          <h1 className="text-3xl font-extrabold text-foreground mb-4">Procesando pago...</h1>
          <p className="text-muted-foreground">Estamos registrando tu solicitud. No cierres esta ventana.</p>
        </div>
      </div>
    );
  }

  // ─── Vista: Subir Voucher (Plin / Efectivo) ───────────────────────────
  if (checkoutState.step === "upload-voucher") {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-4 sm:py-6">
        <Button variant="ghost" className="px-0" onClick={() => setCheckoutState(previous => ({ ...previous, step: "pending" }))}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Volver a mi reserva
        </Button>
        <CheckoutProgress step={checkoutState.step} />
        <ReservationDeadline expiresAt={expiresAt} now={now} />

        <div className="space-y-5 rounded-2xl border border-border bg-card p-4 sm:p-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Subir comprobante de pago</h1>
            <p className="mt-1 text-sm text-muted-foreground">{cohort.course?.name || cohort.name} · Operación {checkoutState.operationNumber}</p>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
            <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium">
              <span>{installments > 1 ? `Cuota ${installmentNumber} de ${installments}` : "Pago único"}</span>
              <strong className="text-lg tabular-nums text-primary">S/ {formatMoney(finalPrice)}</strong>
            </p>
            {transferMethod && <TransferAccountDetails key={transferMethod} method={transferMethod} account={transferAccount} />}
            {cashPayment && <p className="text-sm text-muted-foreground">Si ya coordinaste el pago en efectivo, adjunta tu comprobante.</p>}
            {admissionsHref && <Button asChild variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal">
              <a href={admissionsHref} target={whatsappHref ? "_blank" : undefined} rel={whatsappHref ? "noreferrer" : undefined}>
                {whatsappHref && <WhatsAppLogo className="size-4 shrink-0" />}
                {whatsappHref ? "WhatsApp de Admisión" : "Correo de Admisión"}
              </a>
            </Button>}
          </div>

          <div className="space-y-3">
            <label htmlFor="voucher-upload" className="block text-sm font-semibold">Adjunta tu comprobante</label>
            <input
              id="voucher-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={uploadingVoucher}
              aria-describedby="voucher-formats"
              className="block w-full min-w-0 rounded-xl border border-input bg-background p-2 text-sm file:mr-2 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-primary focus-visible:ring-2 focus-visible:ring-ring"
              onChange={(event) => {
                setVoucherFile(event.target.files?.[0] || null);
                setVoucherError("");
              }}
            />
            <p id="voucher-formats" className="text-xs text-muted-foreground">JPG, PNG, WEBP o PDF de hasta 15 MB.</p>
            {voucherError && <p role="alert" className="text-sm text-destructive">{voucherError}</p>}
            <Button className="min-h-12 w-full whitespace-normal rounded-xl font-semibold" disabled={!voucherFile || uploadingVoucher} onClick={handleUploadVoucher}>
              {uploadingVoucher ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4 shrink-0" aria-hidden="true" />}
              {uploadingVoucher ? "Enviando…" : "Enviar comprobante"}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11 w-full whitespace-normal" onClick={() => setCheckoutState((prev) => ({ ...prev, step: "pending" }))}>
              Subir más tarde
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const freeEnrollment = finalPrice <= 0;
  const cashSelected = selectedMethod === "EFECTIVO";
  const onlineSelected = isCulqiWallet(selectedMethod);
  const buttonLabel = freeEnrollment ? "Confirmar inscripción"
    : selectedMethod === "YAPE_ONLINE" ? "Pagar con Yape"
    : selectedMethod === "PLIN_QR" ? "Pagar con QR"
    : cashSelected ? (whatsappHref ? "Reservar y coordinar por WhatsApp" : "Reservar y coordinar con Admisión")
    : "Reservar y ver datos de pago";
  const paymentHelp = onlineSelected ? "Completa el pago en el siguiente paso. El estado se actualizará al confirmarse."
    : cashSelected ? "Recibirás un código de reserva para coordinar el pago en efectivo."
    : "Primero verás los datos de pago. El acceso se activa al validar el comprobante.";

  return (
    <div className="checkout-page mx-auto max-w-5xl space-y-4 py-4 sm:space-y-6 sm:py-6">
      <Link href="/dashboard/catalog" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Cambiar edición
      </Link>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Completa tu inscripción</h1>
        <p className="mt-2 text-sm text-muted-foreground">{freeEnrollment ? "Confirma tu inscripción para acceder al aula." : "Al continuar, reservamos tu vacante por 48 horas."}</p>
      </header>
      {!freeEnrollment && <CheckoutProgress step={checkoutState.step} />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <aside aria-labelledby="checkout-edition-title" className="space-y-3 rounded-xl border border-border bg-card p-4 lg:col-start-2 lg:row-start-1">
          <div>
            <h2 id="checkout-edition-title" className="font-semibold">{cohort.course?.name || cohort.name}</h2>
            {cohort.course?.name && cohort.name !== cohort.course.name && <p className="mt-1 text-sm text-muted-foreground">{cohort.name}</p>}
            <p className="mt-1 text-sm text-muted-foreground">{cohortModalityLabel(cohort.modality)}</p>
          </div>
          <ProgramEditionSummary cohort={summaryCohort} perInstallment={finalPrice} />
        </aside>

        <form
          id="checkout-method-form"
          className="space-y-4 lg:col-start-1 lg:row-start-1"
          onSubmit={(event) => { event.preventDefault(); if (!isProcessing) void handleContinue(); }}
          noValidate
        >
          {!freeEnrollment && <>
            <h2 className="text-lg font-semibold">Elige cómo pagar</h2>
            <fieldset disabled={isProcessing} className="min-w-0 space-y-4">
              {onlineOptions.length > 0 && <PaymentMethodGroup title="Pago en línea" options={onlineOptions} selected={selectedMethod} onSelect={setSelectedMethod} />}
              <PaymentMethodGroup title="Transferencia con comprobante" options={TRANSFER_OPTIONS} selected={selectedMethod} onSelect={setSelectedMethod} />
              <PaymentMethodGroup title="Pago coordinado con Admisión" options={[CASH_OPTION]} selected={selectedMethod} onSelect={setSelectedMethod} />

              {(cashSelected || onlineSelected) && (
                <div className="space-y-2 rounded-xl border border-border bg-card p-4">
                  <label htmlFor="checkout-phone" className="flex items-center gap-2 text-sm font-semibold">
                    <Phone className="size-4 text-primary" aria-hidden="true" />
                    {cashSelected ? "Celular para coordinar el pago" : "Celular de contacto (opcional)"}
                  </label>
                  <Input
                    id="checkout-phone"
                    ref={phoneInput}
                    type="tel"
                    autoComplete="tel"
                    placeholder="Ej. 987 654 321"
                    required={cashSelected}
                    aria-invalid={!!phoneError}
                    aria-describedby={phoneError ? "checkout-phone-error" : "checkout-phone-hint"}
                    value={checkoutPhone}
                    onChange={(event) => {
                      setContactPhone(event.target.value);
                      setPhoneError("");
                    }}
                  />
                  {phoneError && <p id="checkout-phone-error" role="alert" className="text-sm text-destructive">{phoneError}</p>}
                  <p id="checkout-phone-hint" className="text-xs text-muted-foreground">{cashSelected ? "Admisión usará este número para contactarte." : "Puedes usar el número de tu perfil."}</p>
                </div>
              )}
            </fieldset>
            <p className="text-sm text-muted-foreground">{paymentHelp}</p>
          </>}
        </form>
      </div>

      <div className="sticky -bottom-4 z-20 -mx-4 flex flex-col gap-2 border-t border-border bg-card px-4 py-3 shadow-[0_-5px_20px_-12px_var(--foreground)] sm:-bottom-5 sm:-mx-5 sm:flex-row sm:items-center sm:justify-between sm:px-5 md:static md:mx-0 md:rounded-xl md:border md:shadow-none">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 sm:justify-start">
          <p className="font-semibold tabular-nums">{freeEnrollment ? "Inscripción gratuita" : `Pagas hoy S/ ${formatMoney(finalPrice)}`}</p>
          {!freeEnrollment && <p className="text-xs text-muted-foreground">{installments > 1 ? `Cuota ${installmentNumber} de ${installments}` : "Pago único"}</p>}
        </div>
        <Button form="checkout-method-form" type="submit" variant="enrollment" className="h-auto min-h-11 whitespace-normal rounded-xl text-sm font-semibold" disabled={isProcessing}>
          {isProcessing && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {isProcessing ? "Registrando inscripción…" : buttonLabel}
        </Button>
      </div>
    </div>
  );
}
