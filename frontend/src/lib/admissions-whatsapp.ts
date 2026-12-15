export function admissionsWhatsAppNumber(value?: string | null) {
  const number = value?.replace(/\D/g, "");
  return number && /^\d{8,15}$/.test(number) && number !== "51999999999" ? number : "";
}
