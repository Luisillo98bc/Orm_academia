import { CAMPUS_TIME_ZONE } from "@/lib/course-date";

export function reservationExpired(expiresAt: string | null | undefined, now: number) {
  return Boolean(expiresAt && Date.parse(expiresAt) <= now);
}

export function ReservationDeadline({ expiresAt, now }: { expiresAt?: string | null; now: number }) {
  if (!expiresAt || !Number.isFinite(Date.parse(expiresAt))) return null;

  const deadline = new Intl.DateTimeFormat("es-PE", {
    dateStyle: "medium", timeStyle: "short", timeZone: CAMPUS_TIME_ZONE,
  }).format(new Date(expiresAt));
  const minutes = Math.ceil((Date.parse(expiresAt) - now) / 60_000);
  const expired = minutes <= 0;
  const hours = Math.floor(minutes / 60);
  const remaining = hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;

  return (
    <p className={`text-sm font-medium ${expired ? "text-destructive" : "text-warning-foreground"}`}>
      {expired ? "Reserva vencida el " : `Reserva activa por ${remaining}. Vence el `}
      <time dateTime={expiresAt}>{deadline}</time> (hora de Perú).
    </p>
  );
}
