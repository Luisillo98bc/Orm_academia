"use client";

import { useState, useMemo } from "react";
import {
  ChevronLeft, ChevronRight, Video,
  ClipboardList, Loader2
} from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { SummaryStrip } from "@/components/dashboard/workspace-tabs";
import { useRemoteData } from "@/lib/use-remote-data";
import { DataSection } from "@/components/dashboard/data-section";
import { Button } from "@/components/ui/button";
import { ClassSessionCard } from "@/components/dashboard/class-session-card";
import { CAMPUS_TIME_ZONE, useSessionClock, type CalendarEvent } from "@/lib/class-sessions";
import { useAuth } from "@/components/auth-provider";
import Link from "next/link";


const MONTH_NAMES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];
const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function calendarDate(value: string | number, timeZone = CAMPUS_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).formatToParts(new Date(value));
  const year = Number(parts.find(part => part.type === "year")?.value);
  const month = Number(parts.find(part => part.type === "month")?.value);
  const day = Number(parts.find(part => part.type === "day")?.value);
  return new Date(year, month - 1, day);
}

export default function CalendarPage() {
  const { user } = useAuth();
  const manager = Boolean(user?.roles?.some((r) => ["ADMIN", "DOCENTE"].includes(r)));
  const now = useSessionClock();
  const resource = useRemoteData<CalendarEvent[]>("/academic/calendar-events");
  const events = resource.data || [];
  const loading = resource.loading;
  const [course, setCourse] = useState("");
  const [cohort, setCohort] = useState("");
  const [view, setView] = useState(manager ? "month" : "agenda");
  const [showEarlier, setShowEarlier] = useState(false);
  const [currentDate, setCurrentDate] = useState(() => calendarDate(Date.now()));
  const [filter, setFilter] = useState<"all" | "class" | "evaluation">("all");

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    let startDay = firstDay.getDay() - 1;
    if (startDay < 0) startDay = 6; // Sunday adjustment

    const days: (number | null)[] = [];
    for (let i = 0; i < startDay; i++) days.push(null);
    for (let d = 1; d <= lastDay.getDate(); d++) days.push(d);
    return days;
  }, [year, month]);

  const eventDates = useMemo(() => new Map((resource.data ?? []).map(event => [
    event.id, calendarDate(event.date, event.type === "class" ? event.timeZone : undefined),
  ])), [resource.data]);

  const today = calendarDate(now);
  const isCurrentMonth = month === today.getMonth() && year === today.getFullYear();
  const isToday = (day: number) =>
    day === today.getDate() && isCurrentMonth;

  // Eventos del día seleccionado (hoy por defecto)
  const [selectedDay, setSelectedDay] = useState<number | null>(today.getDate());
  const monthEvents = events.filter(event => {
    const date = eventDates.get(event.id);
    return date?.getFullYear() === year && date.getMonth() === month
      && (!course || event.courseName === course) && (!cohort || event.cohortName === cohort)
      && (filter === "all" || event.type === filter);
  }).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const getEventsForDay = (day: number) => monthEvents.filter(event => eventDates.get(event.id)?.getDate() === day);
  const selectedEvents = selectedDay ? getEventsForDay(selectedDay) : [];
  const agenda = isCurrentMonth && !showEarlier
    ? monthEvents.filter(event => (eventDates.get(event.id)?.getDate() ?? 0) >= today.getDate())
    : monthEvents;

  const prevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
    setSelectedDay(1);
  };
  const nextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
    setSelectedDay(1);
  };
  const goToToday = () => {
    const date = calendarDate(Date.now());
    setCurrentDate(date);
    setSelectedDay(date.getDate());
    setShowEarlier(false);
  };

  const renderEvent = (event: CalendarEvent) => event.type === "class" ? (
    <ClassSessionCard session={event} now={now} manager={manager} teacherWorkflow={user?.roles[0] === "DOCENTE"} />
  ) : (
    <article className="rounded-xl border bg-card p-4">
      <p className="text-xs font-semibold text-muted-foreground">{event.isPublished === false ? "Evaluación en borrador" : "Entrega"}</p>
      <h3 className="mt-1 font-semibold">{event.cohortId && !manager ? <Link className="hover:underline" href={`/dashboard/aula/${event.cohortId}#activity-${event.id}`}>{event.title}</Link> : event.title}</h3>
      <p className="text-sm text-muted-foreground">{event.courseName} · {event.cohortName}</p>
      <time dateTime={event.date} className="text-sm text-muted-foreground">{new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: CAMPUS_TIME_ZONE }).format(new Date(event.date))} · Hora de Lima</time>
    </article>
  );

  if (loading) {
    return (
      <div className="flex justify-center items-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Agenda" title="Calendario académico" description="Consulta sesiones de clase y fechas de entrega." actions={<div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={goToToday}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-border bg-background hover:bg-muted transition-colors"
          >
            Hoy
          </button>
          {(["all", "class", "evaluation"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === f
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {f === "class" && <Video className="h-3.5 w-3.5" />}
              {f === "evaluation" && <ClipboardList className="h-3.5 w-3.5" />}
              {f === "all" ? "Todos" : f === "class" ? "Clases" : "Evaluaciones"}
            </button>
          ))}
        </div>} />
      <div className="workspace-toolbar"><label>Curso<select value={course} onChange={event => { setCourse(event.target.value); setCohort(""); }}><option value="">Todos los cursos</option>{Array.from(new Set(events.map(event => event.courseName))).map(name => <option key={name}>{name}</option>)}</select></label><label>Edición<select value={cohort} onChange={event => setCohort(event.target.value)}><option value="">Todas las ediciones</option>{Array.from(new Set(events.filter(event => !course || event.courseName === course).map(event => event.cohortName))).map(name => <option key={name}>{name}</option>)}</select></label><div className="ml-auto flex gap-1" role="group" aria-label="Vista del calendario"><Button variant={view === "month" ? "default" : "outline"} aria-pressed={view === "month"} onClick={() => setView("month")}>Mes</Button><Button variant={view === "agenda" ? "default" : "outline"} aria-pressed={view === "agenda"} onClick={() => setView("agenda")}>Agenda</Button></div></div>
      <DataSection {...resource} label="calendario académico">
      <SummaryStrip items={[{ label: "Eventos del mes", value: monthEvents.length }, { label: "Sesiones de clase", value: monthEvents.filter(event => event.type === "class").length }, { label: "Evaluaciones y entregas", value: monthEvents.filter(event => event.type === "evaluation").length }]} />
      {view === "agenda" && <section className="dashboard-panel p-5">
        <div className="mb-4 flex items-center justify-between">
          <Button variant="ghost" aria-label="Mes anterior" onClick={prevMonth}><ChevronLeft className="h-4 w-4" /></Button>
          <h2>{MONTH_NAMES[month]} {year}</h2>
          <Button variant="ghost" aria-label="Mes siguiente" onClick={nextMonth}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        {isCurrentMonth && <label className="mb-4 flex w-fit items-center gap-2 text-sm"><input type="checkbox" checked={showEarlier} onChange={event => setShowEarlier(event.target.checked)} /> Mostrar días anteriores</label>}
        <ol className="space-y-3">{agenda.map(event => <li key={event.id}>{renderEvent(event)}</li>)}</ol>
        {!agenda.length && <p className="py-12 text-center text-sm text-muted-foreground">No hay eventos para las fechas y filtros seleccionados.</p>}
      </section>}
      <div hidden={view !== "month"}>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calendar Grid */}
        <div className="lg:col-span-2 rounded-xl border border-border/50 bg-card p-6">
          <div className="flex items-center justify-between mb-6">
            <button aria-label="Mes anterior" onClick={prevMonth} className="p-2 hover:bg-muted rounded-lg transition-colors">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h3 className="text-lg font-semibold">
              {MONTH_NAMES[month]} {year}
            </h3>
            <button aria-label="Mes siguiente" onClick={nextMonth} className="p-2 hover:bg-muted rounded-lg transition-colors">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {DAY_NAMES.map((d) => (
              <div key={d} className="text-center text-xs font-medium text-muted-foreground py-2">
                {d}
              </div>
            ))}
            {calendarDays.map((day, i) => {
              if (!day) return <div key={`empty-${i}`} />;
              const dayEvents = getEventsForDay(day);
              const hasClass = dayEvents.some((e) => e.type === "class");
              const hasEval = dayEvents.some((e) => e.type === "evaluation");
              const selected = selectedDay === day;

              return (
                <button
                  key={day}
                  aria-label={`${day} de ${MONTH_NAMES[month]}, ${dayEvents.length} eventos`}
                  aria-pressed={selected}
                  onClick={() => setSelectedDay(day)}
                  className={`relative p-2 rounded-lg text-sm transition-colors min-h-[52px] flex flex-col items-center ${
                    selected
                      ? "bg-primary text-primary-foreground ring-2 ring-primary/30"
                      : isToday(day)
                      ? "bg-primary/10 text-primary font-bold"
                      : "hover:bg-muted"
                  }`}
                >
                  <span>{day}</span>
                  {(hasClass || hasEval) && (
                    <div className="flex gap-0.5 mt-1">
                      {hasClass && (
                        <span className={`w-1.5 h-1.5 rounded-full ${selected ? "bg-primary-foreground" : "bg-primary"}`} />
                      )}
                      {hasEval && (
                        <span className={`w-1.5 h-1.5 rounded-full ${selected ? "bg-primary-foreground" : "bg-[var(--hero-accent)]"}`} />
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-4 mt-4 pt-4 border-t border-border/30 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-primary" /> Clase</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[var(--hero-accent)]" /> Evaluación</span>
          </div>
        </div>

        {/* Day Detail Sidebar */}
        <div className="rounded-xl border border-border/50 bg-card p-6">
          <h3 className="font-semibold mb-4">
            {selectedDay
              ? `${selectedDay} de ${MONTH_NAMES[month]}`
              : "Selecciona un día"}
          </h3>
          {selectedEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No hay eventos para este día
            </p>
          ) : (
            <div className="space-y-3">
              {selectedEvents.map((event) => <div key={event.id}>{renderEvent(event)}</div>)}
            </div>
          )}
        </div>
      </div>
      </div>
      </DataSection>
    </div>
  );
}
