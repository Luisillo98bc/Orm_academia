"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { CULQI_WALLET_LABELS, type CulqiWalletMethod } from "@/lib/culqi-wallets";

type CulqiConfig = {
  settings: { title: string; currency: "PEN"; amount: number; order?: string };
  client: { email: string };
  options: {
    lang: "es";
    modal: boolean;
    installments: boolean;
    paymentMethods: Record<string, boolean>;
  };
};

type CulqiCheckout = {
  open(): void;
  close(): void;
  token?: { id?: string };
  order?: { id?: string };
  error?: { user_message?: string };
  culqi: () => void;
};

type CulqiWindow = Window & {
  CulqiCheckout?: new (publicKey: string, config: CulqiConfig) => CulqiCheckout;
};

const SDK_URL = "https://js.culqi.com/checkout-js";
let sdkPromise: Promise<NonNullable<CulqiWindow["CulqiCheckout"]>> | null = null;

function loadCulqi() {
  const browser = window as CulqiWindow;
  if (browser.CulqiCheckout) return Promise.resolve(browser.CulqiCheckout);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<NonNullable<CulqiWindow["CulqiCheckout"]>>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error("No se pudo cargar Culqi. Vuelve a intentar."));
    };
    const timeout = window.setTimeout(fail, 12_000);
    script.onerror = fail;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (browser.CulqiCheckout) resolve(browser.CulqiCheckout);
      else fail();
    };
    document.head.appendChild(script);
  }).catch((error) => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}

interface OnlinePaymentStatus {
  status: string;
  chargeAttemptKey?: string | null;
  culqiOrderId?: string | null;
  culqiReviewRequiredAt?: string | null;
  enrollment: { status: string; reservationExpiresAt?: string | null };
}

export function CulqiPaymentPanel({ paymentId, amount, method, publicKey, email, phone, paymentHref, onCompleted, onChangeMethod }: {
  paymentId: string;
  amount: number;
  method: CulqiWalletMethod;
  publicKey: string | null;
  email: string;
  phone: string;
  paymentHref: string;
  onCompleted: (enrollmentStatus: string) => void;
  onChangeMethod: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [poll, setPoll] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const inFlight = useRef(false);
  const checkoutRef = useRef<CulqiCheckout | null>(null);

  useEffect(() => () => checkoutRef.current?.close(), []);

  useEffect(() => {
    if (!poll) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let checks = 0;
    const check = async () => {
      try {
        const status: OnlinePaymentStatus = await fetchApi(`/payments/${paymentId}/online-status`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (status.status === "COMPLETED") {
          checkoutRef.current?.close();
          setPoll(false);
          onCompleted(status.enrollment.status);
          return;
        }
        if (status.culqiReviewRequiredAt || status.status === "REJECTED") {
          setAwaitingConfirmation(true);
          setPoll(false);
          setError("Admisión está revisando este pago. Consulta el detalle en Mis Pagos.");
          return;
        }
        setAwaitingConfirmation(Boolean(status.chargeAttemptKey || status.culqiOrderId));
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure, "No pudimos consultar el pago."));
      }
      if (!controller.signal.aborted && ++checks < 12) timer = window.setTimeout(check, 5_000);
      else if (!controller.signal.aborted) setPoll(false);
    };
    void check();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [onCompleted, paymentId, poll]);

  async function openCheckout() {
    if (!publicKey || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const Checkout = await loadCulqi();
      let orderId: string | undefined;
      if (method === "PLIN_QR") {
        const order: { orderId: string } = await fetchApi("/payments/create-order", {
          method: "POST",
          body: JSON.stringify({ paymentId, phone }),
        });
        orderId = order.orderId;
      }
      checkoutRef.current?.close();
      const instance = new Checkout(publicKey, {
        settings: { title: "VALTEKIA ACADEMY", currency: "PEN", amount: Math.round(amount * 100), order: orderId },
        client: { email },
        options: {
          lang: "es",
          modal: true,
          installments: false,
          paymentMethods: { tarjeta: false, yape: method === "YAPE_ONLINE", billetera: method === "PLIN_QR", agente: false, bancaMovil: false, cuotealo: false },
        },
      });
      checkoutRef.current = instance;
      instance.culqi = () => {
        if (method === "PLIN_QR" && instance.order) {
          setMessage("Espera la confirmación del pago de tu orden.");
          setPoll(true);
          return;
        }
        if (method === "YAPE_ONLINE" && instance.token?.id && !inFlight.current) {
          const tokenId = instance.token.id;
          inFlight.current = true;
          setBusy(true);
          instance.close();
          void fetchApi("/payments/charge", {
            method: "POST",
            body: JSON.stringify({ paymentId, tokenId }),
          }).then(() => {
            setMessage("Consultando la confirmación del pago.");
            setPoll(true);
          }).catch((failure: unknown) => {
            setError(getErrorMessage(failure, "No pudimos confirmar el cargo. Consulta el estado antes de reintentar."));
            setPoll(true);
          }).finally(() => {
            inFlight.current = false;
            setBusy(false);
          });
          return;
        }
        if (instance.error) setError(instance.error.user_message || "Culqi no completó el pago. Revisa los datos e intenta nuevamente.");
      };
      instance.open();
        if (orderId) {
        setAwaitingConfirmation(true);
        setMessage("Escanea el QR que muestra Culqi desde Plin o una billetera compatible.");
        setPoll(true);
      }
    } catch (failure) {
      setError(getErrorMessage(failure, "No pudimos abrir el pago con Culqi."));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h1 className="text-2xl font-bold text-foreground">{CULQI_WALLET_LABELS[method]}</h1>
      <p className="text-sm text-muted-foreground">
        {method === "YAPE_ONLINE"
          ? "Genera tu código en Aprobar compras desde Yape e ingrésalo en el checkout de Culqi."
          : "Culqi genera un QR con el importe de tu matrícula."}
      </p>
      <p className="text-lg font-semibold text-primary">S/ {amount.toFixed(2)}</p>
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      {(error || !publicKey) && <p role="alert" className="text-sm text-destructive">{error || "El pago en línea aún no está disponible."}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || awaitingConfirmation || !publicKey} onClick={() => void openCheckout()}>
          {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
          {method === "PLIN_QR" ? "Abrir QR de Culqi" : "Pagar con Yape"}
        </Button>
        <Button variant="outline" disabled={busy || poll} onClick={() => { setError(""); setPoll(true); }}>Consultar pago</Button>
        <Button variant="ghost" disabled={busy || awaitingConfirmation} onClick={onChangeMethod}>Elegir otro método</Button>
        <Button asChild variant="ghost"><Link href={paymentHref}>Ver Mis Pagos</Link></Button>
      </div>
    </section>
  );
}
