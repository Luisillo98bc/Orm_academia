const unifiedSapphireBadge = {
  badge: "border border-primary/15 bg-accent/85 text-accent-foreground",
  edge: "border-t-primary",
  highlight: "#dfeaf5",
} as const;

export const academicColors = {
  blue: unifiedSapphireBadge,
  teal: {
    ...unifiedSapphireBadge,
    badge: "border border-[#b9d9eb] bg-[#e1f2fc] text-[#174d6d] dark:border-[#36596d] dark:bg-[#1a3548] dark:text-[#b7e2fb]",
  },
  violet: {
    ...unifiedSapphireBadge,
    badge: "border border-[#d8caef] bg-[#f0e9fa] text-[#563b7a] dark:border-[#5a4772] dark:bg-[#372a48] dark:text-[#dfcdf9]",
  },
  green: {
    ...unifiedSapphireBadge,
    badge: "border border-[#b9ddcc] bg-[#e1f3e9] text-[#225943] dark:border-[#356653] dark:bg-[#1c3d32] dark:text-[#b7e7cc]",
  },
  orange: unifiedSapphireBadge,
  gold: {
    badge: "border border-[var(--hero-accent)]/35 bg-[var(--warning)]/70 text-[var(--warning-foreground)]",
    edge: "border-t-[var(--hero-accent)]",
    highlight: "#fceed6",
  },
} as const;

export type AcademicTone = keyof typeof academicColors;

const webArea = { label: "Programación y Web", tone: "teal", terms: /\b(programacion|web|aplicaciones moviles|full[ -]?stack|frontend|backend|react|expo|javascript|typescript|flutter)\b/ } as const;
const gamesArea = { label: "Videojuegos", tone: "blue", terms: /\b(game|videojuegos|roblox)\b/ } as const;

const programAreas = [
  webArea,
  { label: "Diseño UX/UI", tone: "violet", terms: /\b(diseno|ux|ui|figma)\b/ },
  { label: "Inteligencia artificial", tone: "violet", terms: /\b(ai|ia|inteligencia artificial|machine learning)\b/ },
  gamesArea,
  { label: "Robótica", tone: "green", terms: /\b(robotech|robotica|arduino)\b/ },
  { label: "Datos y Python", tone: "green", terms: /\b(datos|python|excel|sql|power bi|analitica)\b/ },
  { label: "Cloud y Proyectos", tone: "orange", terms: /\b(cloud|aws|azure|devops|proyectos|scrum|agile)\b/ },
] as const;

export function getAcademicArea(courseName?: string | null) {
  if (!courseName) return undefined;
  const name = courseName.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  if (/\bweb creators\b/.test(name)) return webArea;
  if (/\bpython game lab\b/.test(name)) return gamesArea;
  const matches = programAreas.filter(({ terms }) => terms.test(name));
  return matches.length === 1 ? matches[0] : undefined;
}
