const labels = {
  ONLINE: "Virtual en vivo",
  PRESENCIAL: "Presencial",
  HIBRIDA: "Híbrida",
} as const;

export function normalizeCohortModality(value?: string | null) {
  const modality = value?.trim().toUpperCase();
  if (modality === "IN_PERSON") return "PRESENCIAL";
  if (modality === "HYBRID") return "HIBRIDA";
  if (modality === "ONLINE" || modality === "PRESENCIAL" || modality === "HIBRIDA") return modality;
}

export function cohortModalityLabel(value?: string | null) {
  const modality = normalizeCohortModality(value);
  return modality ? labels[modality] : "Modalidad por confirmar";
}
