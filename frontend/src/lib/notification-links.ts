export type VoucherOutcome = "PENDING" | "APPROVED" | "REJECTED" | "UNAVAILABLE";
export type CaseOutcomeStatus = "PENDING" | "HANDLED" | "UNAVAILABLE";

export interface CaseOutcome {
  status: CaseOutcomeStatus;
  label: string;
  detail?: string;
}

export interface CampusNotification {
  id: string;
  title: string;
  message: string | null;
  type: string | null;
  isRead: boolean;
  actionUrl: string | null;
  createdAt: string;
  voucherOutcome?: VoucherOutcome;
  caseOutcome?: CaseOutcome;
}

export const voucherOutcomeLabels = {
  PENDING: "Pendiente de revisión",
  APPROVED: "Pago aprobado",
  REJECTED: "Revisión cerrada",
  UNAVAILABLE: "Comprobante no disponible",
} satisfies Record<VoucherOutcome, string>;

export function notificationOutcome(item: CampusNotification): CaseOutcome | null {
  if (item.caseOutcome) return item.caseOutcome;
  if (!item.voucherOutcome) return null;
  const status: CaseOutcomeStatus =
    item.voucherOutcome === "PENDING"
      ? "PENDING"
      : item.voucherOutcome === "UNAVAILABLE"
        ? "UNAVAILABLE"
        : "HANDLED";
  return {
    status,
    label: voucherOutcomeLabels[item.voucherOutcome],
  };
}

export function notificationAction(item: CampusNotification) {
  const raw = item.actionUrl;
  if (!raw?.startsWith("/dashboard") || raw.includes("\\")) return null;
  const target = new URL(raw, "https://campus.invalid");
  if (target.origin !== "https://campus.invalid" || (target.pathname !== "/dashboard" && !target.pathname.startsWith("/dashboard/"))) return null;

  const { pathname, searchParams } = target;
  const href = `${pathname}${target.search}${target.hash}`;
  const handled = item.caseOutcome?.status === "HANDLED";

  if (pathname === "/dashboard/admissions" && searchParams.has("voucher")) {
    return {
      href,
      label: !item.voucherOutcome || item.voucherOutcome === "PENDING" ? "Revisar comprobante" : "Ver resultado",
    };
  }
  if (pathname === "/dashboard/payments") {
    if (handled) return { href, label: "Ver resultado del pago" };
    return {
      href,
      label: searchParams.get("view") === "culqi-review" ? "Revisar cobro Culqi" : "Revisar pago",
    };
  }
  if (pathname === "/dashboard/my-payments") {
    if (item.caseOutcome?.label === "Pendiente de pago") return { href, label: "Completar pago" };
    return { href, label: "Ver mi pago" };
  }
  if (pathname === "/dashboard/prospects") {
    return { href, label: handled ? "Ver ficha del prospecto" : "Atender prospecto" };
  }
  if (pathname === "/dashboard/rrhh/enrollments") {
    return { href, label: handled ? "Ver matrícula" : "Revisar matrícula" };
  }
  if (pathname === "/dashboard/support") {
    return { href, label: handled ? "Ver ticket" : "Abrir ticket" };
  }
  if (pathname === "/dashboard/rrhh/contracts") {
    return { href, label: handled ? "Ver contrato" : "Revisar contrato" };
  }
  if (pathname === "/dashboard/my-contracts") {
    return { href, label: handled ? "Ver mi contrato" : "Revisar mi contrato" };
  }
  if (pathname.startsWith("/dashboard/my-courses/")) {
    if (searchParams.get("seccion") === "tareas") return { href, label: "Ir a la tarea" };
    if (searchParams.get("resume") === "1") return { href, label: "Continuar donde lo dejé" };
    return { href, label: "Entrar al aula" };
  }
  if (pathname.startsWith("/dashboard/aula/")) {
    return { href, label: "Revisar entrega" };
  }

  const labels: Record<string, string> = {
    "/dashboard/users": "Abrir ficha del usuario",
    "/dashboard/my-courses": "Ver mis cursos",
  };
  return { href, label: labels[pathname] ?? "Ir al caso" };
}
