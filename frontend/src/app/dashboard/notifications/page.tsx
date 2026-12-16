"use client";

import { DevicePushSettings } from "@/components/dashboard/device-push-settings";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Bell, Check, CheckCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { SummaryStrip } from "@/components/dashboard/workspace-tabs";
import { notificationAction, notificationOutcome, type CampusNotification } from "@/lib/notification-links";

interface Preferences {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
  contractAlerts: boolean;
  academicAlerts: boolean;
  paymentAlerts: boolean;
}

const defaultPreferences: Preferences = {
  emailEnabled: true,
  whatsappEnabled: true,
  pushEnabled: true,
  contractAlerts: true,
  academicAlerts: true,
  paymentAlerts: true,
};

const typeLabels: Record<string, string> = {
  payment: "Pagos", academic: "Académicas", contract: "Contratos", prospect: "Prospectos",
  admissions_prospect: "Solicitudes de información", admissions_signup: "Nuevos registros",
  admissions_enrollment: "Avisos de Admisión",
  support: "Soporte", system: "Sistema", info: "Información",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function NotificationsPage() {
  const [items, setItems] = useState<CampusNotification[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [savedCampusEnabled, setSavedCampusEnabled] = useState<boolean | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [marking, setMarking] = useState(false);
  const request = useRef({ version: 0 });
  const limit = 15;
  const typeOptions = Array.from(new Set([...types, ...(typeFilter ? [typeFilter] : [])]))
    .sort((a, b) => (typeLabels[a] ?? a).localeCompare(typeLabels[b] ?? b, "es"));

  const load = useCallback(async () => {
    const current = ++request.current.version;
    setLoading(true);
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(limit), unreadOnly: String(unreadOnly) });
      if (typeFilter) query.set("type", typeFilter);
      const result = await fetchApi(`/communication/notifications/page?${query}`);
      if (current !== request.current.version) return;
      const history: CampusNotification[] = result?.data || [];
      setTypes(result?.types ?? history.map((item) => item.type || "system"));
      setItems(history);
      setTotal(result?.total || 0);
      setUnread(result?.unread || 0);
      const lastPage = Math.max(1, Math.ceil((result?.total || 0) / limit));
      if (page > lastPage) setPage(lastPage);
    } catch (error: unknown) {
      if (current === request.current.version) {
        toast.error(getErrorMessage(error, "No se pudieron cargar las notificaciones"));
      }
    } finally {
      if (current === request.current.version) setLoading(false);
    }
  }, [page, unreadOnly, typeFilter]);

  useEffect(() => {
    const pending = request.current;
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => {
      window.clearTimeout(timeoutId);
      pending.version++;
    };
  }, [load]);

  useEffect(() => {
    let current = true;
    void fetchApi("/communication/notifications/preferences").then((data) => {
      if (!current) return;
      const saved = { ...defaultPreferences, ...(data || {}) };
      setPreferences(saved);
      setSavedCampusEnabled(saved.pushEnabled);
    }).catch((failure) => {
      if (current) toast.error(getErrorMessage(failure, "No se pudieron consultar tus preferencias"));
    });
    return () => { current = false; };
  }, []);

  const markOneAsRead = async (id: string, refresh = true) => {
    const target = items.find((item) => item.id === id);
    if (target && !target.isRead) {
      try { await fetchApi(`/communication/notifications/${id}/read`, { method: "PATCH" }); }
      catch { toast.error("No se pudo marcar la notificación como leída"); return; }
      setUnread((current) => Math.max(0, current - 1));
      setItems((current) => current.map((item) => (item.id === id ? { ...item, isRead: true } : item)));
      if (refresh) await load();
    }
  };

  const markAllAsRead = async () => {
    setMarking(true);
    try {
      await fetchApi("/communication/notifications/read-all", { method: "PATCH" });
      await load();
      toast.success("Notificaciones marcadas como leídas");
    } catch { toast.error("No se pudieron marcar las notificaciones"); }
    finally { setMarking(false); }
  };

  const savePreferences = async () => {
    setSaving(true);
    try {
      await fetchApi("/communication/notifications/preferences", {
        method: "PATCH",
        body: JSON.stringify(preferences),
      });
      setSavedCampusEnabled(preferences.pushEnabled);
      toast.success("Preferencias actualizadas");
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, "No se pudieron guardar las preferencias"));
    } finally {
      setSaving(false);
    }
  };

  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Centro personal" title="Notificaciones" description="Consulta tus avisos y decide qué comunicaciones deseas recibir." />
      <DevicePushSettings campusEnabled={savedCampusEnabled} />
      <SummaryStrip items={[{ label: "Sin leer", value: unread }, { label: "Resultados", value: total, detail: typeFilter ? typeLabels[typeFilter] || typeFilter : unreadOnly ? "Solo sin leer" : "Historial completo" }]} />
      <div className="workspace-toolbar">
        <label>Tipo de notificación
          <select value={typeFilter} onChange={event => { setTypeFilter(event.target.value); setPage(1); }}>
            <option value="">Todos los tipos</option>
            {typeOptions.map(type => <option key={type} value={type}>{typeLabels[type] || type}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6" aria-labelledby="notifications-title">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div><h2 id="notifications-title" className="flex items-center gap-2 text-lg font-semibold"><Bell className="h-5 w-5 text-primary" />Historial</h2><p className="mt-1 text-sm text-muted-foreground">{unread} sin leer</p></div>
            <div className="flex items-center gap-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unreadOnly} onChange={(event) => { setUnreadOnly(event.target.checked); setPage(1); }} />Solo sin leer</label><Button variant="outline" size="sm" onClick={() => void markAllAsRead()} disabled={unread === 0 || marking}><CheckCheck className="mr-2 h-4 w-4" />Marcar todas</Button></div>
          </div>
          {loading ? (
            <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-7 animate-spin text-primary" aria-label="Cargando" /></div>
          ) : items.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center text-center text-muted-foreground">
              <Bell className="mb-3 size-8" aria-hidden="true" /><p>No hay notificaciones para mostrar.</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {items.map(item => {
                const action = notificationAction(item);
                const outcome = notificationOutcome(item);
                const outcomeTone = outcome?.status === "HANDLED" ? "success" : outcome?.status === "PENDING" ? "warning" : "neutral";
                const outcomeIcon = outcome?.status === "HANDLED" ? CheckCircle2 : outcome?.status === "PENDING" ? Clock3 : AlertCircle;
                return (
                  <article key={item.id} className={`relative py-5 first:pt-5 ${!item.isRead ? "rounded-lg bg-primary/[.04] px-3 -mx-3 sm:px-4 sm:-mx-4" : ""}`}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0">
                        <h3 className={`text-sm font-semibold ${!item.isRead ? "text-primary" : ""}`}>{item.title}</h3>
                        {item.message && <p className="mt-1 break-words text-sm text-muted-foreground">{item.message}</p>}
                        {outcome && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <StatusBadge tone={outcomeTone} icon={outcomeIcon}>
                              {outcome.label}
                            </StatusBadge>
                            {outcome.detail && <span className="text-xs text-muted-foreground">{outcome.detail}</span>}
                          </div>
                        )}
                      </div>
                      <time dateTime={item.createdAt} className="shrink-0 text-xs text-muted-foreground">{formatDate(item.createdAt)}</time>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {action && (
                        <Button asChild size="sm" variant={outcome?.status === "HANDLED" ? "outline" : "default"}>
                          <Link href={action.href} onClick={() => void markOneAsRead(item.id, false)} className="gap-1.5">
                            {action.label}
                            <ArrowUpRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      )}
                      {!item.isRead && <button type="button" onClick={() => void markOneAsRead(item.id)} className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"><Check className="size-3.5" aria-hidden="true" />Marcar leída</button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <div className="mt-5 flex items-center justify-between border-t border-border pt-4"><span className="text-sm text-muted-foreground">Página {page} de {pages}</span><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Página anterior" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1}><ChevronLeft className="h-4 w-4" /></Button><Button variant="outline" size="icon" aria-label="Página siguiente" onClick={() => setPage((current) => Math.min(pages, current + 1))} disabled={page >= pages}><ChevronRight className="h-4 w-4" /></Button></div></div>
        </section>
        <section className="h-fit rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6" aria-labelledby="preferences-title">
          <h2 id="preferences-title" className="text-lg font-semibold">Preferencias</h2><p className="mt-1 text-sm text-muted-foreground">Ajusta avisos operativos de tu cuenta.</p>
          <div className="mt-5 space-y-4">{([['emailEnabled', 'Avisos por correo'], ['whatsappEnabled', 'Avisos por WhatsApp'], ['pushEnabled', 'Avisos dentro del campus'], ['contractAlerts', 'Contratos y vencimientos'], ['academicAlerts', 'Actividad académica'], ['paymentAlerts', 'Pagos y matrículas']]).map(([key, label]) => <label key={key} className="flex items-center justify-between gap-4 text-sm"><span>{label}</span><input type="checkbox" checked={preferences[key as keyof Preferences]} onChange={(event) => setPreferences((current) => ({ ...current, [key]: event.target.checked }))} aria-label={label} /></label>)}</div>
          <Button className="mt-6 w-full" onClick={() => void savePreferences()} disabled={saving}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar preferencias</Button>
        </section>
      </div>
    </div>
  );
}
