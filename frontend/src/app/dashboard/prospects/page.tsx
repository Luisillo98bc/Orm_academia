"use client";

import { WhatsAppLogo } from "@/components/whatsapp-logo";
import { downloadWorkbook } from "@/lib/export-utils";

import { QueryState } from "@/components/dashboard/query-state";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Bookmark,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Download,
  Loader2,
  Mail,
  MessageSquarePlus,
  MinusCircle,
  Phone,
  PhoneCall,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  UserRoundCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { getSocialSourceLabel } from "@/lib/course-campaign";
import { subscribeLiveSync } from "@/lib/live-sync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import type { Cohort, User } from "@/types/domain";
import { PageHeader } from "@/components/dashboard/page-header";
import { MetricCard } from "@/components/dashboard/metric-card";
import { TablePagination } from "@/components/dashboard/table-pagination";
import { ProspectJourney } from "@/components/dashboard/prospect-journey";

type Status = "NEW" | "CONTACTED" | "INTERESTED" | "ENROLLED" | "LOST";

const compactProspects = "(max-width: 63.999rem)";
function subscribeToProspectLayout(notify: () => void) {
  const media = window.matchMedia(compactProspects);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

interface Note {
  id: string;
  content: string;
  createdAt: string;
  author: { firstName: string; lastName: string } | null;
}

interface Prospect {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  message?: string | null;
  source: string;
  status: Status;
  nextFollowUpAt?: string | null;
  lastContactAt?: string | null;
  enrollment?: { id: string; status: string; deletedAt?: string | null } | null;
  createdAt: string;
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
  cohort?: { id: string; course: { name: string }; name: string } | null;
  notes: Note[];
}

const labels: Record<Status, string> = {
  NEW: "Nuevo",
  CONTACTED: "Contactado",
  INTERESTED: "Interesado",
  ENROLLED: "Matriculado",
  LOST: "Descartado",
};

type SourceCounts = { source: string; prospects: number; confirmed: number };

const enrollmentLabels: Record<string, string> = {
  ACTIVE: "Matrícula confirmada",
  COMPLETED: "Curso completado",
  PENDING_PAYMENT: "Matrícula pendiente de pago",
  PENDING_AUTHORIZATION: "Matrícula pendiente de confirmación",
  DROPPED: "Matrícula retirada",
  SUSPENDED: "Matrícula suspendida",
};

import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";

const crmToneMap: Record<Status, { tone: StatusTone; icon: typeof Sparkles }> = {
  NEW: { tone: "info", icon: Sparkles },
  CONTACTED: { tone: "warning", icon: PhoneCall },
  INTERESTED: { tone: "info", icon: Bookmark },
  ENROLLED: { tone: "success", icon: CheckCircle2 },
  LOST: { tone: "neutral", icon: MinusCircle },
};

function formatSource(source: string): { label: string; badgeClass: string } {
  const inquiryLabel = getSocialSourceLabel(source) ?? (source === "COHORT_INQUIRY" ? "Ficha del curso" : undefined);
  if (inquiryLabel) {
    return { label: inquiryLabel, badgeClass: "bg-primary/10 text-primary border-primary/20" };
  }
  if (source.includes("LIBRO_RECLAMACIONES")) {
    return { label: "Libro Reclamaciones", badgeClass: "bg-[var(--error-surface)] text-[var(--error-text)] border-[var(--error-text)]/20" };
  }
  if (source.includes("BROCHURE")) {
    return { label: "Temario PDF", badgeClass: "bg-primary/10 text-primary border-primary/20" };
  }
  if (source.includes("EFECTIVO")) {
    return { label: "Reserva Efectivo", badgeClass: "bg-[var(--warning)] text-[var(--warning-foreground)] border-[var(--warning-foreground)]/20" };
  }
  if (source.includes("CHECKOUT")) {
    return { label: "Checkout Web", badgeClass: "bg-primary/10 text-primary border-primary/20" };
  }
  if (source.includes("MANUAL") || source.includes("DIRECT")) {
    return { label: "Ingreso Manual", badgeClass: "bg-muted text-muted-foreground border-border" };
  }
  return { label: "Web Landing", badgeClass: "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success-foreground)]/20" };
}

function cleanPhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 9) return `51${digits}`;
  return digits;
}

function cleanPhoneForTel(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (/^\d{9}$/.test(cleaned)) return `+51${cleaned}`;
  return cleaned;
}

function toLocalDateTimeInput(date: Date): string {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

const CONTACT_CHANNELS = ["Llamada", "WhatsApp", "Correo", "Otro"] as const;
const QUICK_CONTACT_OUTCOMES = [
  "Pidió más información",
  "No contestó",
  "Interesado en matricularse",
  "Pidió volver a llamar",
] as const;

export default function ProspectsPage() {
  const { user } = useAuth();
  const isAdmin = Boolean(user?.roles?.includes("ADMIN"));
  const [items, setItems] = useState<Prospect[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [stats, setStats] = useState<{ byStatus: Partial<Record<Status, number>>; overdue: number; bySource?: SourceCounts[] }>({
    byStatus: {},
    overdue: 0,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [requestedProspectId, setRequestedProspectId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const isCompact = useSyncExternalStore(subscribeToProspectLayout, () => window.matchMedia(compactProspects).matches, () => false);
  const [filter, setFilter] = useState("");
  const [cohortFilter, setCohortFilter] = useState("");
  const [assignedFilter, setAssignedFilter] = useState("");
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const activeRequest = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [total, setTotal] = useState(0);
  const [view, setView] = useState<"list" | "board">("list");
  const [onlyDue, setOnlyDue] = useState(false);
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [contactChannel, setContactChannel] = useState<(typeof CONTACT_CHANNELS)[number]>("Llamada");
  const [contactOutcome, setContactOutcome] = useState("");
  const [contactNextStatus, setContactNextStatus] = useState<Status>("CONTACTED");
  const [contactNextFollowUp, setContactNextFollowUp] = useState("");
  const [contactDraftForId, setContactDraftForId] = useState<string | null>(null);

  const isDue = (item: Prospect) => !!item.nextFollowUpAt && new Date(item.nextFollowUpAt) <= new Date() && !["ENROLLED", "LOST"].includes(item.status);
  const isNewUnassigned = (item: Prospect) => item.status === "NEW" && !item.assignedTo;
  const priorityTier = (item: Prospect) =>
    isDue(item) ? 0 : isNewUnassigned(item) ? 1 : ["ENROLLED", "LOST"].includes(item.status) ? 3 : 2;
  const visibleItems = items.toSorted((a, b) => priorityTier(a) - priorityTier(b));

  function filterOverdue(enabled: boolean) {
    setOnlyDue(enabled);
    if (enabled) setOnlyUnassigned(false);
    setRequestedProspectId(null);
    setPage(1);
  }

  function filterUnassigned(enabled: boolean) {
    setOnlyUnassigned(enabled);
    if (enabled) setOnlyDue(false);
    setRequestedProspectId(null);
    setPage(1);
  }

  // Modal para nuevo prospecto manual
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newForm, setNewForm] = useState({
    name: "",
    email: "",
    phone: "",
    cohortId: "",
    assignedToId: "",
    source: "MANUAL",
    status: "NEW" as Status,
    message: "",
    nextFollowUpAt: "",
  });

  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    const { signal } = request;
    try {
      const query = new URLSearchParams();
      if (filter) query.set("status", filter);
      if (cohortFilter) query.set("cohortId", cohortFilter);
      if (assignedFilter) query.set("assignedToId", assignedFilter);
      if (search.trim()) query.set("search", search.trim());
      if (onlyDue) query.set("overdue", "true");
      if (onlyUnassigned) query.set("unassigned", "true");
      query.set("page", String(page));
      query.set("limit", String(pageSize));

      const [prospects, summary, staffResponse, cohortsResponse] = await Promise.all([
        fetchApi(`/prospects?${query}`, { signal }),
        fetchApi("/prospects/stats", { signal }),
        isAdmin ? fetchApi("/users?limit=100", { signal }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        fetchApi("/academic/public/cohorts", { signal }).catch(() => []),
      ]);
      if (signal.aborted) return;

      const staff = staffResponse?.data || staffResponse || [];
      const prospectRows: Prospect[] = prospects?.data || prospects || [];
      const targetId = requestedProspectId;
      let resolvedRows = prospectRows;
      if (targetId && !prospectRows.some((item) => item.id === targetId)) {
        const directProspect = await fetchApi(`/prospects/${encodeURIComponent(targetId)}`, { signal }).catch(() => null) as Prospect | null;
        if (signal.aborted) return;
        if (directProspect?.id) {
          resolvedRows = [directProspect, ...prospectRows];
        }
      }
      setItems(resolvedRows);
      setTotal(prospects?.pagination?.total || prospectRows.length);
      setStats(summary || { byStatus: {}, overdue: 0 });
      setUsers(staff.filter((u: User) => u.isActive !== false));
      setCohorts(cohortsResponse || []);
      setSelectedId((current) => {
        if (current && resolvedRows.some((item) => item.id === current)) {
          return current;
        }
        if (targetId && resolvedRows.some((item) => item.id === targetId)) {
          return targetId;
        }
        return resolvedRows[0]?.id || null;
      });
    } catch {
      if (!signal.aborted) toast.error("No se pudieron cargar los prospectos");
    } finally {
      if (!signal.aborted) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }, [filter, cohortFilter, assignedFilter, search, page, isAdmin, requestedProspectId, onlyDue, onlyUnassigned]);

  useEffect(() => {
    const id = window.setTimeout(load, 250);
    const unsubscribe = subscribeLiveSync(() => void load());
    return () => {
      window.clearTimeout(id);
      unsubscribe();
      activeRequest.current?.abort();
    };
  }, [load]);

  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) || null,
    [items, selectedId],
  );
  const welcomeMessage = selected ? `¡Hola, ${selected.name.split(" ")[0]}! Tu matrícula en ${selected.cohort?.course.name || "VALTEKIA ACADEMY"} está confirmada. Entra a Mis cursos en el campus para revisar el horario y preparar tu primera clase. Si necesitas ayuda para ingresar, escríbenos.` : "";
  const welcomeNumber = selected?.phone ? cleanPhoneForWhatsApp(selected.phone) : "";
  const welcomeHref = /^\d{8,15}$/.test(welcomeNumber)
    ? `https://wa.me/${welcomeNumber}?text=${encodeURIComponent(welcomeMessage)}`
    : selected?.email ? `mailto:${selected.email}?subject=${encodeURIComponent("Bienvenida a VALTEKIA ACADEMY")}&body=${encodeURIComponent(welcomeMessage)}` : undefined;
  const advisors = new Map<string, Pick<User, "id" | "firstName" | "lastName">>(
    (isAdmin ? users : []).map(person => [person.id, person]),
  );
  if (user) advisors.set(user.id, { id: user.id, firstName: user.firstName ?? "Mi cuenta", lastName: user.lastName ?? "" });
  if (selected?.assignedTo) advisors.set(selected.assignedTo.id, selected.assignedTo);

  function openProspect(id: string) {
    setSelectedId(id);
    setMobileDetailOpen(isCompact);
  }

  const effectiveContactStatus: Status =
    selected && contactDraftForId === selected.id
      ? contactNextStatus
      : selected?.status === "NEW"
        ? "CONTACTED"
        : selected?.status ?? "CONTACTED";

  const effectiveNextFollowUp =
    selected && contactDraftForId === selected.id
      ? contactNextFollowUp
      : selected?.nextFollowUpAt
        ? toLocalDateTimeInput(new Date(selected.nextFollowUpAt))
        : "";

  const applyFollowUpPreset = (preset: "2h" | "tomorrow10" | "3d" | "clear") => {
    if (!selected) return;
    setContactDraftForId(selected.id);
    if (preset === "clear") {
      setContactNextFollowUp("");
      return;
    }
    const target = new Date();
    if (preset === "2h") {
      target.setHours(target.getHours() + 2, 0, 0, 0);
    } else if (preset === "tomorrow10") {
      target.setDate(target.getDate() + 1);
      target.setHours(10, 0, 0, 0);
    } else {
      target.setDate(target.getDate() + 3);
      target.setHours(10, 0, 0, 0);
    }
    setContactNextFollowUp(toLocalDateTimeInput(target));
  };

  const logContactAndFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || saving) return;
    const summary = contactOutcome.trim();
    if (!summary && !effectiveNextFollowUp) {
      toast.error("Indica qué pasó en el contacto o define la fecha del siguiente seguimiento");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        status: effectiveContactStatus,
        markContacted: true,
        nextFollowUpAt: effectiveNextFollowUp ? new Date(effectiveNextFollowUp).toISOString() : null,
      };
      if (!selected.assignedTo && user?.id) {
        payload.assignedToId = user.id;
      }
      await fetchApi(`/prospects/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (summary) {
        await fetchApi(`/prospects/${selected.id}/notes`, {
          method: "POST",
          body: JSON.stringify({ content: `[${contactChannel}] ${summary}` }),
        });
      }
      setContactOutcome("");
      setContactDraftForId(null);
      toast.success("Contacto y próximo seguimiento guardados");
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo guardar el registro de contacto"));
    } finally {
      setSaving(false);
    }
  };

  const update = async (data: Record<string, unknown>) => {
    if (!selected) return;
    setSaving(true);
    try {
      await fetchApi(`/prospects/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      toast.success("Prospecto actualizado");
      await load();
    } catch {
      toast.error("No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  };

  const addNote = async () => {
    if (!selected || !note.trim()) return;
    setSaving(true);
    try {
      await fetchApi(`/prospects/${selected.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ content: note }),
      });
      setNote("");
      toast.success("Nota registrada");
      await load();
    } catch {
      toast.error("No se pudo guardar la nota");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.name.trim()) {
      toast.error("Ingresa el nombre del prospecto");
      return;
    }
    if (!newForm.email.trim() && !newForm.phone.trim()) {
      toast.error("Ingresa al menos un teléfono o correo de contacto");
      return;
    }

    setCreating(true);
    try {
      await fetchApi("/prospects/admin", {
        method: "POST",
        body: JSON.stringify({
          name: newForm.name.trim(),
          email: newForm.email.trim() || undefined,
          phone: newForm.phone.trim() || undefined,
          cohortId: newForm.cohortId || undefined,
          assignedToId: newForm.assignedToId || undefined,
          source: newForm.source,
          status: newForm.status,
          message: newForm.message.trim() || undefined,
          nextFollowUpAt: newForm.nextFollowUpAt ? new Date(newForm.nextFollowUpAt).toISOString() : undefined,
        }),
      });

      toast.success("Prospecto registrado exitosamente");
      setShowCreateModal(false);
      setNewForm({
        name: "",
        email: "",
        phone: "",
        cohortId: "",
        assignedToId: "",
        source: "MANUAL",
        status: "NEW",
        message: "",
        nextFollowUpAt: "",
      });
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo registrar el prospecto"));
    } finally {
      setCreating(false);
    }
  };

  const active =
    (stats.byStatus.NEW || 0) +
    (stats.byStatus.CONTACTED || 0) +
    (stats.byStatus.INTERESTED || 0);

  const statCards = [
    { icon: Users, value: active, label: "Prospectos activos", tone: "info" as const },
    { icon: UserRoundCheck, value: stats.byStatus.INTERESTED || 0, label: "Interesados", tone: "primary" as const },
    { icon: CalendarClock, value: stats.overdue, label: "Seguimientos vencidos", tone: "warning" as const },
    { icon: UserCheck, value: stats.byStatus.ENROLLED || 0, label: "Matriculados", tone: "success" as const },
  ];

  const funnelSteps: Status[] = ["NEW", "CONTACTED", "INTERESTED", "ENROLLED"];
  const funnelTotal = Object.values(stats.byStatus).reduce((sum, count) => sum + count, 0);
  const totalsByChannel = new Map<string, { prospects: number; confirmed: number }>();
  for (const row of stats.bySource ?? []) {
    const channel = formatSource(row.source).label;
    const totals = totalsByChannel.get(channel) ?? { prospects: 0, confirmed: 0 };
    totalsByChannel.set(channel, { prospects: totals.prospects + row.prospects, confirmed: totals.confirmed + row.confirmed });
  }
  const channels = [...totalsByChannel.entries()].sort((a, b) => b[1].confirmed - a[1].confirmed || b[1].prospects - a[1].prospects);

  const handleExportExcel = async () => {
    if (!visibleItems.length) {
      toast.error("No hay prospectos visibles para exportar");
      return;
    }
    const headers = ["Nombre", "Correo", "Teléfono", "Programa", "Origen", "Estado", "Asesor", "Fecha Registro"];
    const rows = visibleItems.map((p) => [
      p.name,
      p.email || "",
      p.phone || "",
      p.cohort?.course?.name || p.cohort?.name || "Consulta general",
      formatSource(p.source).label,
      labels[p.status],
      p.assignedTo ? `${p.assignedTo.firstName} ${p.assignedTo.lastName}` : "Sin asignar",
      new Date(p.createdAt),
    ]);
    try {
      await downloadWorkbook(headers, rows, "prospectos-" + new Date().toISOString().slice(0, 10), "Prospectos");
      toast.success("Reporte de prospectos descargado");
    } catch { toast.error("No se pudo descargar el reporte de prospectos."); }
  };

  const prospectDetails = selected && (
    <>
      {/* Header Profile & Status Selector */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start border-b pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold [overflow-wrap:anywhere] text-foreground">{selected.name}</h2>
            <StatusBadge tone={crmToneMap[selected.status].tone} icon={crmToneMap[selected.status].icon}>
              {labels[selected.status]}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Registrado el {new Date(selected.createdAt).toLocaleString("es-PE")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground">Estado:</label>
          <select
            value={selected.status}
            disabled={saving}
            onChange={(e) =>
              void update({
                status: e.target.value,
                markContacted: e.target.value === "CONTACTED",
              })
            }
            className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {(Object.keys(labels) as Status[]).map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Direct Actions: Call, WhatsApp & Email */}
      <div className="flex flex-wrap items-center gap-2.5">
        {selected.phone && (
          <a
            href={`tel:${cleanPhoneForTel(selected.phone)}`}
            onClick={() => setContactChannel("Llamada")}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition"
          >
            <PhoneCall className="h-4 w-4" aria-hidden="true" />
            Llamar ({selected.phone})
          </a>
        )}
        {selected.phone && (
          <a
            href={`https://wa.me/${cleanPhoneForWhatsApp(selected.phone)}?text=${encodeURIComponent(
              `¡Hola ${selected.name.split(" ")[0]}! Te saluda el equipo de Admisiones de la academia. Vimos tu interés en ${
                selected.cohort?.course?.name || "nuestros programas"
              }. ¿En qué podemos ayudarte para tu inscripción?`,
            )}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => setContactChannel("WhatsApp")}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--success)] border border-[var(--success-foreground)]/20 px-4 py-2 text-xs font-semibold text-[var(--success-foreground)] shadow-sm hover:opacity-90 transition"
          >
            <WhatsAppLogo className="size-4" />
            Abrir WhatsApp
          </a>
        )}
        {selected.email && (
          <a
            href={`mailto:${selected.email}?subject=${encodeURIComponent(
              `Información sobre ${selected.cohort?.course?.name || "nuestra oferta académica"}`,
            )}`}
            onClick={() => setContactChannel("Correo")}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold hover:bg-muted transition"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Enviar correo
          </a>
        )}
      </div>

      {/* Registrar contacto y próximo seguimiento en el mismo lugar */}
      <form onSubmit={logContactAndFollowUp} className="space-y-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Registrar contacto y próximo seguimiento</h3>
          {selected.lastContactAt && (
            <span className="text-xs text-muted-foreground">
              Último contacto: {new Date(selected.lastContactAt).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima" })}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Canal de contacto">
          {CONTACT_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setContactChannel(ch)}
              aria-pressed={contactChannel === ch}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                contactChannel === ch
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {ch}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="prospect-contact-outcome" className="text-xs font-medium text-foreground">
            ¿Qué pasó en el contacto?
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CONTACT_OUTCOMES.map((quick) => (
              <button
                key={quick}
                type="button"
                onClick={() => setContactOutcome((prev) => (prev.trim() ? `${prev.trim()}. ${quick}` : quick))}
                className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
              >
                + {quick}
              </button>
            ))}
          </div>
          <textarea
            id="prospect-contact-outcome"
            rows={2}
            value={contactOutcome}
            disabled={saving}
            onChange={(e) => setContactOutcome(e.target.value)}
            placeholder="Ej.: Contestó llamada, pidió horario de la noche y confirmar envío de temario..."
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="prospect-contact-status" className="text-xs font-medium text-foreground">
              Estado tras contacto
            </label>
            <select
              id="prospect-contact-status"
              value={effectiveContactStatus}
              disabled={saving}
              onChange={(e) => {
                setContactDraftForId(selected.id);
                setContactNextStatus(e.target.value as Status);
              }}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {(Object.keys(labels) as Status[]).map((s) => (
                <option key={s} value={s}>
                  {labels[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="prospect-next-followup-inline" className="text-xs font-medium text-foreground">
              ¿Cuándo toca el siguiente contacto?
            </label>
            <Input
              id="prospect-next-followup-inline"
              type="datetime-local"
              value={effectiveNextFollowUp}
              disabled={saving}
              onChange={(e) => {
                setContactDraftForId(selected.id);
                setContactNextFollowUp(e.target.value);
              }}
              className="text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => applyFollowUpPreset("2h")}>En 2 h</Button>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => applyFollowUpPreset("tomorrow10")}>Mañana 10:00</Button>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => applyFollowUpPreset("3d")}>En 3 días</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => applyFollowUpPreset("clear")}>Sin fecha</Button>
          </div>
          <Button type="submit" size="sm" disabled={saving}>
            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Guardar contacto
          </Button>
        </div>
      </form>

      {/* Contact and Academic Interest Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-4 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Datos de Contacto
          </p>
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">Correo:</span>
            <p className="text-sm font-medium [overflow-wrap:anywhere] text-foreground">
              {selected.email || "No registrado"}
            </p>
          </div>
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">Teléfono:</span>
            <p className="text-sm font-medium tabular-nums text-foreground">
              {selected.phone || "No registrado"}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Interés Académico y Origen
          </p>
          <div>
            <span className="text-xs text-muted-foreground">Programa:</span>
            <p className="text-sm font-medium text-foreground">
              {selected.cohort?.course.name || selected.cohort?.name || "Consulta general"}
            </p>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Canal de origen:</span>
            <p className="text-xs font-medium text-muted-foreground">
              {formatSource(selected.source).label} ({selected.source})
            </p>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Matrícula</span>
            {selected.enrollment && !selected.enrollment.deletedAt ? (
              <Link href={`/dashboard/rrhh/enrollments?enrollment=${encodeURIComponent(selected.enrollment.id)}`} className="block text-sm font-semibold text-primary underline-offset-4 hover:underline">
                {enrollmentLabels[selected.enrollment.status] ?? "Ver matrícula"}
              </Link>
            ) : <p className="text-sm text-muted-foreground">Sin matrícula vinculada</p>}
          </div>
        </div>
      </div>

      {selected.enrollment && !selected.enrollment.deletedAt && <ProspectJourney key={selected.id} prospectId={selected.id} welcomeHref={welcomeHref} />}

      {/* Message */}
      {selected.message && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Mensaje o consulta inicial
          </p>
          <p className="rounded-xl border border-border/60 bg-muted/10 p-3.5 text-sm leading-relaxed text-foreground whitespace-pre-wrap">
            {selected.message}
          </p>
        </div>
      )}

      {/* Responsable & Próximo Seguimiento */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-xl border border-border/60 bg-card p-4">
        <div className="space-y-1.5">
          <label htmlFor="prospect-advisor" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Asesor Responsable
          </label>
          <select
            id="prospect-advisor"
            value={selected.assignedTo?.id || ""}
            disabled={saving}
            onChange={(e) => void update({ assignedToId: e.target.value })}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Sin asignar</option>
            {[...advisors.values()].map((u) => (
              <option key={u.id} value={u.id}>
                {u.firstName} {u.lastName}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="prospect-follow-up" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Próximo Seguimiento
          </label>
          <Input
            id="prospect-follow-up"
            key={`${selected.id}-${selected.nextFollowUpAt ?? ""}`}
            type="datetime-local"
            disabled={saving}
            defaultValue={
              selected.nextFollowUpAt
                ? new Date(
                    new Date(selected.nextFollowUpAt).getTime() -
                      new Date(selected.nextFollowUpAt).getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : ""
            }
            onBlur={(event) => {
              if (event.currentTarget.value === event.currentTarget.defaultValue) return;
              void update({ nextFollowUpAt: event.currentTarget.value ? new Date(event.currentTarget.value).toISOString() : null });
            }}
            className="text-sm"
          />
          {selected.lastContactAt && <p className="text-xs text-muted-foreground">Último contacto {new Date(selected.lastContactAt).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" })}</p>}
        </div>
      </div>

      {/* Follow-up Notes Timeline */}
      <div className="space-y-3 pt-2">
        <h3 className="text-sm font-semibold text-foreground">
          Bitácora de seguimiento ({selected.notes.length})
        </h3>

        <div className="flex gap-2">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void addNote();
            }}
            placeholder="Escribe una nota de la llamada o acuerdo..."
            className="text-sm"
          />
          <Button onClick={addNote} disabled={saving || !note.trim()} className="gap-1.5">
            <MessageSquarePlus className="h-4 w-4" />
            Añadir
          </Button>
        </div>

        <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
          {selected.notes.map((n) => (
            <div
              key={n.id}
              className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1"
            >
              <p className="text-sm text-foreground whitespace-pre-wrap">{n.content}</p>
              <p className="text-[11px] text-muted-foreground">
                {n.author ? `Por ${n.author.firstName} ${n.author.lastName}` : "Formulario de informes"} ·{" "}
                {new Date(n.createdAt).toLocaleString("es-PE")}
              </p>
            </div>
          ))}
          {!selected.notes.length && (
            <p className="py-4 text-center text-xs text-muted-foreground">
              Aún no hay notas registradas para este candidato.
            </p>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <QueryState onChange={params => {
          const id = params.get("prospect");
          const nextSearch = params.get("search");
          setRequestedProspectId(id);
          if (!id && nextSearch === null) return;
          setSearch(nextSearch ?? "");
          setFilter("");
          setCohortFilter("");
          setAssignedFilter("");
          setOnlyDue(false);
          setView("list");
          setPage(1);
          setSelectedId(id);
          setMobileDetailOpen(Boolean(id) && isCompact);
        }} />
        <PageHeader
          eyebrow="Admisiones y Ventas"
          title="Gestión de Prospectos"
          description="Monitorea las oportunidades de matrícula, canal de contacto y próximos seguimientos."
        />
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button asChild variant="outline"><Link href="/dashboard/admissions">Bandeja de Admisión</Link></Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleExportExcel}
            className="gap-2 rounded-xl shadow-sm cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Exportar Excel
          </Button>
          <Button
            onClick={() => setShowCreateModal(true)}
            className="gap-2 rounded-xl shadow-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Nuevo prospecto
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {statCards.map((stat) => (
          <MetricCard key={stat.label} {...stat} />
        ))}
      </div>

      {stats.overdue > 0 && !onlyDue && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning-foreground)]/20 bg-[var(--warning)] px-4 py-3 text-[var(--warning-foreground)]">
          <p className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4" aria-hidden="true" />{stats.overdue} {stats.overdue === 1 ? "prospecto necesita seguimiento" : "prospectos necesitan seguimiento"}</p>
          <Button type="button" size="sm" variant="outline" className="bg-card text-foreground" onClick={() => { setFilter(""); setCohortFilter(""); setAssignedFilter(""); setSearch(""); filterOverdue(true); }}>Ver seguimientos vencidos</Button>
        </div>
      )}

      {/* Funnel Section */}
      <section
        className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm"
        aria-labelledby="prospect-funnel-title"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="prospect-funnel-title" className="font-semibold text-foreground">
              Prospectos por etapa
            </h2>
            <p className="text-sm text-muted-foreground">
              Haz clic en cada etapa para filtrar rápidamente a los candidatos.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-4">
          {funnelSteps.map((step) => {
            const count = stats.byStatus[step] || 0;
            const share = funnelTotal > 0 ? Math.round((count / funnelTotal) * 100) : 0;
            const isSelected = filter === step;

            return (
              <button
                key={step}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setFilter(isSelected ? "" : step);
                  setPage(1);
                }}
                className={`group rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30"
                    : "border-border/70 bg-background hover:-translate-y-px hover:border-primary/40 hover:shadow-sm"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge tone={crmToneMap[step].tone} icon={crmToneMap[step].icon}>{labels[step]}</StatusBadge>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {share}% del total
                  </span>
                </div>
                <p className="mt-3 text-2xl font-bold tabular-nums text-foreground">{count}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300 ease-[var(--ease-out)]"
                    style={{
                      width: `${share}%`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {channels.length > 0 && <details className="rounded-2xl border bg-card p-4 sm:p-5">
        <summary className="cursor-pointer font-semibold">Matrículas por canal de origen</summary>
        <p className="mt-2 text-sm text-muted-foreground">Histórico de prospectos y sus matrículas confirmadas vinculadas.</p>
        <dl className="mt-3 divide-y">
          {channels.map(([channel, counts]) => (
            <div key={channel} className="grid gap-1 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
              <dt className="font-medium">{channel}</dt>
              <dd className="tabular-nums text-muted-foreground">{counts.prospects} {counts.prospects === 1 ? "prospecto" : "prospectos"} · {counts.confirmed} {counts.confirmed === 1 ? "matrícula" : "matrículas"}</dd>
            </div>
          ))}
        </dl>
      </details>}

      {/* Unified Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm sm:grid-cols-12 sm:items-center">
        <div className="relative sm:col-span-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre, correo o teléfono..."
            className="pl-9 text-sm"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Todos los estados</option>
            {(Object.keys(labels) as Status[]).map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            value={cohortFilter}
            onChange={(e) => {
              setCohortFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Todas las ediciones / cursos</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.course?.name || c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <select
            value={assignedFilter}
            onChange={(e) => {
              setAssignedFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Todos los asesores</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.firstName} {u.lastName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Split Layout: List & Detail */}
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="inline-flex max-w-full flex-wrap rounded-xl border border-border bg-card p-1" role="group" aria-label="Presentación de prospectos"><Button size="sm" variant={view === "list" ? "default" : "ghost"} aria-pressed={view === "list"} onClick={() => setView("list")}>Lista y ficha</Button><Button size="sm" variant={view === "board" ? "default" : "ghost"} aria-pressed={view === "board"} onClick={() => setView("board")}>Tablero por etapas</Button></div><div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyDue} onChange={event => filterOverdue(event.target.checked)} />Solo seguimientos vencidos</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyUnassigned} onChange={event => filterUnassigned(event.target.checked)} />Solo nuevas sin responsable</label></div></div>
      {view === "board" && !loading && <section aria-label="Tablero comercial" className="space-y-3"><p className="text-xs text-muted-foreground tabular-nums">Mostrando {visibleItems.length} de los {total} resultados. Los filtros y la paginación también se aplican al tablero.</p><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">{(Object.keys(labels) as Status[]).map(status => <div key={status} className="min-w-0 rounded-xl border border-border bg-muted/40 p-3"><h2 className="mb-3 flex items-center justify-between !text-sm">{labels[status]}<span className="text-xs tabular-nums text-muted-foreground">{visibleItems.filter(item => item.status === status).length}</span></h2><div className="space-y-2">{visibleItems.filter(item => item.status === status).map(item => <button type="button" key={item.id} onClick={() => openProspect(item.id)} aria-haspopup={isCompact ? "dialog" : undefined} aria-pressed={selectedId === item.id} className={`w-full rounded-xl border bg-card p-3 text-left shadow-sm ${selectedId === item.id ? "border-primary ring-1 ring-primary/20" : "border-border hover:border-primary/40"}`}><p className="text-sm font-semibold">{item.name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{item.cohort?.course.name || "Consulta general"}</p><p className={`mt-3 text-xs tabular-nums ${isDue(item) ? "font-semibold text-[var(--error-text)]" : "text-muted-foreground"}`}>{item.nextFollowUpAt ? `${isDue(item) ? "Vencido · " : "Contacto · "}${new Date(item.nextFollowUpAt).toLocaleDateString("es-PE")}` : "Sin seguimiento programado"}</p></button>)}{!visibleItems.some(item => item.status === status) && <p className="py-5 text-center text-xs text-muted-foreground">Sin registros en esta página</p>}</div></div>)}</div></section>}
      {loading ? (
        <div role="status" aria-label="Cargando prospectos" aria-busy="true" className="grid min-h-[400px] overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm lg:grid-cols-[0.85fr_1.15fr]">
          <span className="sr-only">Cargando prospectos</span>
          <div aria-hidden="true" className="divide-y divide-border/60 border-b border-border/70 lg:border-b-0 lg:border-r">
            {Array.from({ length: 5 }, (_, idx) => (
              <div key={idx} className="space-y-2.5 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="shimmer-loading h-4 w-40 rounded-md" />
                  <div className="shimmer-loading h-5 w-20 rounded-full" />
                </div>
                <div className="shimmer-loading h-3 w-32 rounded-md" />
                <div className="shimmer-loading h-3 w-48 rounded-md" />
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="hidden space-y-4 p-6 lg:block">
            <div className="shimmer-loading h-6 w-1/2 rounded-lg" />
            <div className="shimmer-loading h-4 w-1/3 rounded-md" />
            <div className="shimmer-loading h-28 rounded-xl" />
            <div className="shimmer-loading h-36 rounded-xl" />
          </div>
        </div>
      ) : (
        <div className={`grid min-h-[400px] overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm ${view === "list" ? "lg:grid-cols-[0.85fr_1.15fr]" : ""}`}>
          {/* Left Column: Prospect List */}
          <div hidden={view === "board"} className="max-h-[720px] divide-y divide-border/60 overflow-y-auto overscroll-contain border-b lg:border-b-0 lg:border-r border-border/70">
            {visibleItems.map((p) => {
              const sourceInfo = formatSource(p.source);
              const isOverdue = isDue(p);
              const newUnassigned = isNewUnassigned(p);

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openProspect(p.id)}
                  aria-haspopup={isCompact ? "dialog" : undefined}
                  className={`w-full p-4 text-left transition hover:bg-muted/50 ${
                    selectedId === p.id ? "bg-primary/5 ring-1 ring-primary/20" : isOverdue ? "bg-[var(--error-surface)]/30" : newUnassigned ? "bg-[var(--warning)]/25" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground" title={p.name}>{p.name}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground" title={p.cohort?.course.name || "Consulta general"}>
                        {p.cohort?.course.name || "Consulta general"}
                      </p>
                    </div>
                    <StatusBadge tone={crmToneMap[p.status].tone} icon={crmToneMap[p.status].icon} className="shrink-0 text-[10px]">
                      {labels[p.status]}
                    </StatusBadge>
                  </div>

                  {(isOverdue || newUnassigned) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {isOverdue && (
                        <StatusBadge tone="error" icon={CalendarClock} className="text-[10px]">
                          Seguimiento vencido
                        </StatusBadge>
                      )}
                      {newUnassigned && (
                        <StatusBadge tone="warning" icon={Sparkles} className="text-[10px]">
                          Nueva sin responsable
                        </StatusBadge>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${sourceInfo.badgeClass}`}
                    >
                      {sourceInfo.label}
                    </span>
                    {p.email && (
                      <span className="flex min-w-0 items-center gap-1" title={p.email}>
                        <Mail className="h-3 w-3 shrink-0" />
                        <span className="truncate">{p.email}</span>
                      </span>
                    )}
                    {p.phone && (
                      <span className="flex items-center gap-1 shrink-0">
                        <Phone className="h-3 w-3 shrink-0" />
                        {p.phone}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            {!visibleItems.length && (
              <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
                <Users className="h-10 w-10 stroke-[1.5] text-muted-foreground/60" />
                <p className="mt-3 text-sm font-medium">No se encontraron prospectos</p>
                <p className="mt-1 text-xs">Prueba ajustando los filtros de búsqueda.</p>
              </div>
            )}
          </div>

          {/* Right Column: Selected Prospect Detail */}
          {selected ? (
            <div className="hidden max-h-[720px] space-y-6 overflow-y-auto overscroll-contain p-7 lg:block">
              {!isCompact && prospectDetails}
            </div>
          ) : (
            <div className="hidden h-full min-h-[400px] flex-col items-center justify-center p-8 text-center text-muted-foreground lg:flex">
              <Users className="h-12 w-12 stroke-[1.5] text-muted-foreground/40" />
              <p className="mt-3 text-base font-medium">Selecciona un prospecto</p>
              <p className="mt-1 text-xs">
                Elige un candidato de la lista izquierda para ver sus detalles y notas.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Pagination */}
      <TablePagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
      />

      {isCompact && mobileDetailOpen && selected && (
        <Modal title={selected.name} onClose={() => setMobileDetailOpen(false)} dismissOnOutside>
          <div className="w-full max-w-xl self-start space-y-5 rounded-xl border border-border bg-card p-4">
            <Button type="button" variant="ghost" onClick={() => setMobileDetailOpen(false)}>
              <ArrowLeft className="size-4" aria-hidden="true" /> Volver a la lista
            </Button>
            {prospectDetails}
          </div>
        </Modal>
      )}

      {/* Modal: Nuevo Prospecto Manual */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h3 className="text-lg font-bold text-foreground">Nuevo Prospecto Manual</h3>
                <p className="text-xs text-muted-foreground">
                  Registra un interesado captado por teléfono, WhatsApp o presencial.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProspect} className="mt-4 space-y-3.5">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Nombre completo *
                </label>
                <Input
                  required
                  value={newForm.name}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Ej. Roberto Sánchez"
                  className="mt-1"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Teléfono / WhatsApp
                  </label>
                  <Input
                    value={newForm.phone}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="+51 987 654 321"
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Correo electrónico
                  </label>
                  <Input
                    type="email"
                    value={newForm.email}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="candidato@correo.com"
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Programa de interés
                  </label>
                  <select
                    value={newForm.cohortId}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, cohortId: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="">Consulta general / Aún no decide</option>
                    {cohorts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course?.name || c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Asesor responsable
                  </label>
                  <select
                    value={newForm.assignedToId}
                    onChange={(e) =>
                      setNewForm((prev) => ({ ...prev, assignedToId: e.target.value }))
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="">Sin asignar</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.firstName} {u.lastName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Canal de origen
                  </label>
                  <select
                    value={newForm.source}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, source: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="MANUAL">Ingreso Manual (Venta directa)</option>
                    <option value="WHATSAPP">WhatsApp directo</option>
                    <option value="LLAMADA">Llamada telefónica</option>
                    <option value="FACEBOOK">Facebook</option>
                    <option value="INSTAGRAM">Instagram</option>
                    <option value="TIKTOK">TikTok</option>
                    <option value="REFERIDO">Referido por alumno</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Estado inicial
                  </label>
                  <select
                    value={newForm.status}
                    onChange={(e) =>
                      setNewForm((prev) => ({ ...prev, status: e.target.value as Status }))
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="NEW">Nuevo</option>
                    <option value="CONTACTED">Contactado</option>
                    <option value="INTERESTED">Interesado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Próximo seguimiento (opcional)
                </label>
                <Input
                  type="datetime-local"
                  value={newForm.nextFollowUpAt}
                  onChange={(e) =>
                    setNewForm((prev) => ({ ...prev, nextFollowUpAt: e.target.value }))
                  }
                  className="mt-1 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Notas o consulta inicial
                </label>
                <textarea
                  value={newForm.message}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, message: e.target.value }))}
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-input bg-background p-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  placeholder="Detalles sobre lo que busca o acordó..."
                />
              </div>

              <div className="flex justify-end gap-2 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateModal(false)}
                  disabled={creating}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={creating} className="gap-1.5">
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  Guardar prospecto
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
