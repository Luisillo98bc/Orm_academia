import type { SyllabusModule } from "@/types/domain";

export interface FormattedModuleLabel {
  /** Primary eyebrow shown in classroom sidebar & headers (e.g. "Introducción · Documentos" or "Semana 1 · Sesión 01") */
  eyebrow: string;
  /** Prefix used in public syllabus accordions (e.g. "Introducción" or "Semana 1 · Sesión 01" or "Módulo 1") */
  publicPrefix: string;
  /** Compact circular/pill badge (e.g. "00", "S01", "1") */
  badge: string;
  /** True when the module is the pre-session presentation/syllabus block (order === 0) */
  isIntro: boolean;
}

export function isSessionBasedSyllabus(modules: ReadonlyArray<Pick<SyllabusModule, "order">>): boolean {
  return modules.length >= 12 || modules.some((mod) => mod.order === 0);
}

export function formatModuleLabel(
  mod: Pick<SyllabusModule, "order">,
  idx: number,
  allModules: ReadonlyArray<Pick<SyllabusModule, "order">>,
): FormattedModuleLabel {
  if (mod.order === 0) {
    return {
      eyebrow: "Introducción · Documentos",
      publicPrefix: "Presentación",
      badge: "00",
      isIntro: true,
    };
  }

  if (isSessionBasedSyllabus(allModules)) {
    const sessionNum = mod.order >= 1 ? mod.order : idx + 1;
    const weekNum = Math.ceil(sessionNum / 2);
    const padded = String(sessionNum).padStart(2, "0");
    return {
      eyebrow: `Semana ${weekNum} · Sesión ${padded}`,
      publicPrefix: `Semana ${weekNum} · Sesión ${padded}`,
      badge: `S${padded}`,
      isIntro: false,
    };
  }

  return {
    eyebrow: `Semana ${idx + 1}`,
    publicPrefix: `Módulo ${idx + 1}`,
    badge: String(idx + 1),
    isIntro: false,
  };
}
