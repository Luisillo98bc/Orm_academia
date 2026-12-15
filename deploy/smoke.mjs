const frontend = process.env.SMOKE_FRONTEND_URL ?? "http://127.0.0.1:3000";
const api = process.env.SMOKE_API_URL ?? "http://backend:3000/api/v1";

async function check(base, route, type) {
  const response = await fetch(base + route, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok || !response.headers.get("content-type")?.includes(type)) {
    throw new Error(`${route} respondió ${response.status} con un formato inesperado`);
  }
  return response;
}

const [, settings, cohorts] = await Promise.all([
  check(api, "/health/ready", "application/json"),
  check(api, "/settings/public", "application/json").then(response => response.json()),
  check(api, "/academic/public/cohorts", "application/json").then(response => response.json()),
  check(frontend, "/login", "text/html"),
  check(frontend, "/cursos", "text/html"),
]);

if (!settings.academyName || !Array.isArray(cohorts)) {
  throw new Error("La configuración pública o el catálogo tienen un formato inesperado");
}

if (cohorts[0]?.id) {
  const id = encodeURIComponent(cohorts[0].id);
  await Promise.all([
    check(frontend, `/cohorts/${id}`, "text/html"),
    check(frontend, `/checkout/${id}`, "text/html"),
  ]);
}

console.log("Disponibilidad, acceso, catálogo y ruta de compra verificados.");
