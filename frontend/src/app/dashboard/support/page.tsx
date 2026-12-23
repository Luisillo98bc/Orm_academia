"use client";

import { QueryState } from "@/components/dashboard/query-state";

import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Loader2, MessageSquare, Plus, Send, ShieldAlert } from "lucide-react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { PageHeader } from "@/components/dashboard/page-header";
import { SummaryStrip } from "@/components/dashboard/workspace-tabs";
import { DataSection } from "@/components/dashboard/data-section";
import { Modal } from "@/components/ui/modal";
import { useRemoteData } from "@/lib/use-remote-data";

type Ticket = { id: string; subject: string; description: string; status: string; priority: string; category: string; createdAt: string; requester?: { firstName: string; lastName: string }; assignee?: { firstName: string; lastName: string } | null; _count?: { messages: number } };
type TicketDetail = Ticket & { messages: Array<{ id: string; body: string; internalNote: boolean; createdAt: string; author: { firstName: string; lastName: string } }> };

const statusLabel: Record<string, string> = { OPEN: "Abierto", IN_PROGRESS: "En atención", WAITING_USER: "Esperando respuesta", RESOLVED: "Resuelto", CLOSED: "Cerrado" };
const statusBadgeClass: Record<string, string> = {
  OPEN: "bg-[var(--info)] text-[var(--info-foreground)] border-[var(--info-foreground)]/20",
  IN_PROGRESS: "bg-[var(--warning)] text-[var(--warning-foreground)] border-[var(--warning-foreground)]/20",
  WAITING_USER: "bg-[var(--info)] text-[var(--info-foreground)] border-[var(--info-foreground)]/20",
  RESOLVED: "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success-foreground)]/20",
  CLOSED: "bg-muted text-muted-foreground border-border",
};
const priorityLabel: Record<string, string> = { LOW: "Baja", NORMAL: "Media", MEDIUM: "Media", HIGH: "Alta", URGENT: "Urgente" };
const priorityBadgeClass: Record<string, string> = {
  LOW: "bg-muted text-muted-foreground",
  NORMAL: "bg-[var(--info)] text-[var(--info-foreground)]",
  MEDIUM: "bg-[var(--info)] text-[var(--info-foreground)]",
  HIGH: "bg-[var(--warning)] text-[var(--warning-foreground)]",
  URGENT: "bg-[var(--error-surface)] text-[var(--error-text)]",
};

const supportMobileQuery = "(max-width: 63.999rem)";
const filtersClass = "rounded-md border bg-background p-2 text-base sm:text-sm";
const textareaClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-base shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm";

function subscribeSupportLayout(notify: () => void) {
  const query = window.matchMedia(supportMobileQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function TicketConversation({ ticketId, staffId, onUpdate }: {
  ticketId: string;
  staffId?: string;
  onUpdate: () => void;
}) {
  const resource = useRemoteData<TicketDetail>("/support/tickets/" + encodeURIComponent(ticketId));
  const ticket = resource.data;
  const [reply, setReply] = useState("");
  const [internalNote, setInternalNote] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [updating, setUpdating] = useState(false);

  const sendReply = async (event: FormEvent) => {
    event.preventDefault();
    if (reply.trim().length < 2 || sendingReply || updating) return;
    setSendingReply(true);
    try {
      await fetchApi("/support/tickets/" + encodeURIComponent(ticketId) + "/messages", {
        method: "POST",
        body: JSON.stringify({ body: reply, internalNote: Boolean(staffId && internalNote) }),
      });
      setReply("");
      setInternalNote(false);
      await resource.reload();
      onUpdate();
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo enviar el mensaje"));
    } finally {
      setSendingReply(false);
    }
  };

  const updateTicket = async (values: { status?: string; assigneeId?: string }) => {
    if (updating || sendingReply) return;
    setUpdating(true);
    try {
      await fetchApi("/support/tickets/" + encodeURIComponent(ticketId), {
        method: "PATCH", body: JSON.stringify(values),
      });
      await resource.reload();
      onUpdate();
      toast.success("Solicitud actualizada");
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo actualizar la solicitud"));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <DataSection {...resource} label="la conversación">
      {ticket && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{ticket.subject}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className={"rounded-full border px-2.5 py-0.5 text-xs font-semibold " + (statusBadgeClass[ticket.status] || "bg-muted")}>{statusLabel[ticket.status] || ticket.status}</span>
            <span className={"rounded-full px-2.5 py-0.5 text-xs font-semibold " + (priorityBadgeClass[ticket.priority] || "bg-muted")}>Prioridad: {priorityLabel[ticket.priority] || ticket.priority}</span>
          </div>
          {staffId && (
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Cambiar estado" value={ticket.status} disabled={updating || sendingReply} onChange={(event) => void updateTicket({ status: event.target.value })} className={filtersClass}>
                {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <Button type="button" variant="outline" disabled={updating || sendingReply} onClick={() => void updateTicket({ assigneeId: staffId })}>Asignarme</Button>
            </div>
          )}
          <div className="max-h-80 space-y-3 overflow-y-auto overscroll-contain rounded-xl bg-muted/30 p-3">
            {ticket.messages.map((message) => (
              <article key={message.id} className="rounded-lg border bg-card p-3">
                <div className="mb-1 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
                  <p className="font-medium">
                    {message.author.firstName} {message.author.lastName}
                    {message.internalNote && <><ShieldAlert className="ml-1 inline size-3" aria-hidden="true" /> Nota interna</>}
                  </p>
                  <time className="tabular-nums" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString("es-PE")}</time>
                </div>
                <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{message.body}</p>
              </article>
            ))}
          </div>
          <form onSubmit={sendReply} className="space-y-2">
            {staffId && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={internalNote} onChange={(event) => setInternalNote(event.target.checked)} /> Nota interna, visible solo para el equipo</label>}
            <label htmlFor="ticket-reply" className="text-sm font-medium">Respuesta</label>
            <textarea id="ticket-reply" value={reply} onChange={(event) => setReply(event.target.value)} rows={2} minLength={2} required className={textareaClass} />
            <Button type="submit" disabled={sendingReply || updating}>
              {sendingReply ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
              Enviar respuesta
            </Button>
          </form>
        </div>
      )}
    </DataSection>
  );
}

export default function SupportPage() {
  const { user } = useAuth();
  const staffId = user?.roles.some((role) => ["ADMIN", "RRHH"].includes(role)) ? user.id : undefined;
  const isMobile = useSyncExternalStore(subscribeSupportLayout, () => window.matchMedia(supportMobileQuery).matches, () => false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [showCreate, setShowCreate] = useState(!user?.roles.includes("ADMIN"));

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = new URLSearchParams({ page: String(page) });
  if (priority) query.set("priority", priority);
  if (status) query.set("status", status);
  if (debouncedSearch) query.set("search", debouncedSearch);
  const list = useRemoteData<Ticket[]>("/support/tickets?" + query);
  const tickets = list.data?.slice(0, 20) || [];
  const hasNext = (list.data?.length ?? 0) > tickets.length;

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const ticket: Ticket = await fetchApi("/support/tickets", {
        method: "POST", body: JSON.stringify({ subject, description }),
      });
      setSubject("");
      setDescription("");
      setSelectedId(ticket.id);
      await list.reload();
      toast.success("Solicitud creada");
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo crear la solicitud"));
    } finally {
      setCreating(false);
    }
  };

  const conversation = selectedId && (
    <TicketConversation key={selectedId} ticketId={selectedId} staffId={staffId} onUpdate={() => void list.reload()} />
  );

  return (
    <div className="space-y-6">
      <QueryState onChange={(params) => { const ticket = params.get("ticket"); if (ticket) setSelectedId(ticket); }} />
      <PageHeader
        eyebrow="Centro de ayuda"
        title="Soporte y seguimiento"
        description={staffId ? "Prioriza solicitudes, asigna responsables y consulta las respuestas del equipo." : "Envía una solicitud y consulta las respuestas del equipo."}
        actions={<Button onClick={() => setShowCreate(!showCreate)} variant={showCreate ? "outline" : "default"}><Plus className="size-4" aria-hidden="true" />{showCreate ? "Ocultar formulario" : "Nueva solicitud"}</Button>}
      />
      {!list.loading && !list.error && (
        <SummaryStrip items={[
          { label: "En esta página", value: tickets.length },
          { label: "Sin resolver en esta página", value: tickets.filter((ticket) => !["RESOLVED", "CLOSED"].includes(ticket.status)).length },
          { label: "Prioridad alta / urgente", value: tickets.filter((ticket) => ["HIGH", "URGENT"].includes(ticket.priority)).length },
        ]} />
      )}
      <div className={"grid items-start gap-4 " + ((showCreate || selectedId) ? "lg:grid-cols-2" : "")}>
        {showCreate && <Card className="lg:col-start-1"><CardHeader><CardTitle>Nueva solicitud</CardTitle></CardHeader><CardContent>
          <form onSubmit={create} className="space-y-3">
            <label htmlFor="ticket-subject" className="block text-sm font-medium">Asunto</label>
            <Input id="ticket-subject" placeholder="¿En qué necesitas ayuda?" value={subject} onChange={(event) => setSubject(event.target.value)} required />
            <label htmlFor="ticket-description" className="block text-sm font-medium">Descripción</label>
            <textarea id="ticket-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={5} required className={textareaClass} />
            <Button disabled={creating}>{creating && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Enviar solicitud</Button>
          </form>
        </CardContent></Card>}
        <Card className="lg:col-start-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><MessageSquare className="size-5" aria-hidden="true" /> Solicitudes</CardTitle>
            <div className="grid gap-2">
              <Input aria-label="Buscar solicitudes" placeholder="Buscar solicitudes" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
              <div className="flex flex-wrap gap-2">
                <select aria-label="Prioridad" value={priority} onChange={(event) => { setPriority(event.target.value); setPage(1); }} className={filtersClass}>
                  <option value="">Todas las prioridades</option>
                  <option value="LOW">Baja</option><option value="NORMAL">Media</option><option value="HIGH">Alta</option><option value="URGENT">Urgente</option>
                </select>
                <select aria-label="Filtrar por estado" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className={filtersClass}>
                  <option value="">Todos los estados</option>
                  {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <DataSection {...list} label="las solicitudes">
              {tickets.length === 0
                ? <p className="py-6 text-center text-sm text-muted-foreground">No hay solicitudes para estos filtros.</p>
                : <ul className="divide-y divide-border rounded-lg border border-border">
                    {tickets.map((ticket) => (
                      <li key={ticket.id}>
                        <button type="button" aria-haspopup={isMobile ? "dialog" : undefined} aria-pressed={selectedId === ticket.id} onClick={() => setSelectedId(ticket.id)} className={"w-full p-3 text-left hover:bg-muted/40 " + (selectedId === ticket.id ? "bg-primary/5" : "")}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold [overflow-wrap:anywhere]">{ticket.subject}</p>
                            <div className="flex gap-1.5">
                              <span className={"rounded-full border px-2 py-0.5 text-xs " + (statusBadgeClass[ticket.status] || "bg-muted")}>{statusLabel[ticket.status] || ticket.status}</span>
                              <span className={"rounded-full px-2 py-0.5 text-xs " + (priorityBadgeClass[ticket.priority] || "bg-muted")}>{priorityLabel[ticket.priority] || ticket.priority}</span>
                            </div>
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{ticket.description}</p>
                          <p className="mt-2 text-xs text-muted-foreground">{ticket.assignee ? ticket.assignee.firstName + " " + ticket.assignee.lastName : "Sin responsable"} · {ticket._count?.messages || 0} mensajes · {new Date(ticket.createdAt).toLocaleDateString("es-PE")}</p>
                        </button>
                      </li>
                    ))}
                  </ul>}
              {(page > 1 || hasNext) && <div className="mt-4 flex items-center justify-between gap-2">
                <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <span className="text-sm tabular-nums">Página {page}</span>
                <Button variant="outline" disabled={!hasNext} onClick={() => setPage(page + 1)}>Siguiente</Button>
              </div>}
            </DataSection>
          </CardContent>
        </Card>
        {!isMobile && conversation && <Card className="hidden lg:col-start-2 lg:row-start-1 lg:block"><CardContent className="pt-5">{conversation}</CardContent></Card>}
      </div>
      {isMobile && conversation && (
        <Modal title="Conversación de soporte" onClose={() => setSelectedId(null)} dismissOnOutside>
          <div className="w-full max-w-xl self-start space-y-4 rounded-xl border border-border bg-card p-4">
            <Button variant="ghost" onClick={() => setSelectedId(null)}><ArrowLeft className="size-4" aria-hidden="true" /> Volver a solicitudes</Button>
            {conversation}
          </div>
        </Modal>
      )}
    </div>
  );
}
