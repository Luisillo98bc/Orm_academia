export const CAMPUS_TIME_ZONE = "America/Lima";
const campusDateInputFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: CAMPUS_TIME_ZONE });
const courseDateFormats = {
  short: new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: CAMPUS_TIME_ZONE }),
  long: new Intl.DateTimeFormat("es-PE", { dateStyle: "long", timeZone: CAMPUS_TIME_ZONE }),
};

export function campusDateInputValue(date = new Date()) {
  return campusDateInputFormat.format(date);
}

export function formatCourseDate(value?: string | null, style: keyof typeof courseDateFormats = "short") {
  if (!value) return "Por confirmar";
  // Date-only entries describe a day in Peru, rather than an instant at midnight UTC.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00-05:00` : value);
  return Number.isNaN(date.getTime()) ? "Por confirmar" : courseDateFormats[style].format(date);
}
