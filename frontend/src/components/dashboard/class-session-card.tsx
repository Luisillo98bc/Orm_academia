import Link from "next/link";
import { Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { CAMPUS_TIME_ZONE, sessionManagerHref, sessionStatus, type SessionDetails } from "@/lib/class-sessions";

export function ClassSessionCard({ session, now, manager = false, teacherWorkflow = false }: {
  session: SessionDetails;
  now: number;
  manager?: boolean;
  teacherWorkflow?: boolean;
}) {
  const status = sessionStatus(session, now);
  const timeZone = session.timeZone || CAMPUS_TIME_ZONE;
  const manageHref = manager ? sessionManagerHref(session) : undefined;
  const attendanceHref = teacherWorkflow && status === "running" ? sessionManagerHref(session, "attendance") : undefined;
  const recordingHref = teacherWorkflow && status === "ended" && !session.recordingUrl ? sessionManagerHref(session, "recording") : undefined;
  const joinLabel = manager ? "Abrir videollamada" : "Entrar a clase";
  const course = [session.courseName, session.cohortName].filter(Boolean).join(" · ");

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <StatusBadge tone={status === "running" ? "success" : status === "scheduled" ? "info" : "neutral"} icon={Video}>
          {status === "running" ? "En horario de clase" : status === "scheduled" ? "Programada" : "Finalizada"}
        </StatusBadge>
        <h3 className="mt-1 break-words font-semibold">{session.title}</h3>
        {course && <p className="text-sm text-muted-foreground">{course}</p>}
        <time dateTime={session.date} className="mt-1 block text-sm text-muted-foreground">
          {new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(session.date))}
          {` · ${timeZone === CAMPUS_TIME_ZONE ? "Hora de Lima" : timeZone.replaceAll("_", " ")} · `}
          <span className="whitespace-nowrap">{session.durationMinutes ?? 60} min</span>
        </time>
        {status !== "ended" && !session.meetLink && <p className="mt-2 text-sm text-muted-foreground">Enlace pendiente de publicación</p>}
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
      {status !== "ended" && session.meetLink ? (
        <Button asChild className="min-h-11 shrink-0 gap-2">
          <a href={session.meetLink} target="_blank" rel="noreferrer"><Video aria-hidden="true" className="size-4" />{joinLabel}</a>
        </Button>
      ) : status === "ended" && session.recordingUrl ? (
        <Button asChild variant="outline" className="min-h-11 shrink-0">
          <a href={session.recordingUrl} target="_blank" rel="noreferrer">Ver grabación</a>
        </Button>
      ) : status !== "ended" && manageHref && (
        <Button asChild variant={teacherWorkflow ? "default" : "outline"} className="min-h-11 shrink-0"><Link href={manageHref}>Agregar enlace</Link></Button>
      )}
      {attendanceHref && <Button asChild variant="outline"><Link href={attendanceHref}>Tomar asistencia</Link></Button>}
      {recordingHref && <Button asChild><Link href={recordingHref}>Publicar grabación</Link></Button>}
      {teacherWorkflow && status === "ended" && session.cohortId && <Button asChild variant="outline"><Link href={`/dashboard/aula/${session.cohortId}?review=1`}>Revisar entregas</Link></Button>}
      </div>
    </article>
  );
}
