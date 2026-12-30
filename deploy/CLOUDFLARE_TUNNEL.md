# Cloudflare Tunnel en produccion

El tunel se ejecuta como el servicio `cloudflared` de
`compose.production.yaml`. El token vive separado en `deploy/.env.tunnel` y
nunca se inyecta en backend/worker ni se guarda en Git.

## Preparacion en Cloudflare Zero Trust

1. Agrega `valtekia.com` a Cloudflare y configura los nameservers
   que indique Cloudflare (o regístralo directamente en Cloudflare Registrar).
2. Crea un tunel remoto, por ejemplo `valtekia-prod`.
3. Genera el token del tunel y pegalo unicamente en la VM como
   `CLOUDFLARE_TUNNEL_TOKEN`.
4. Crea las rutas publicadas en este orden:

   - Hostname `valtekia.com`, path `api/*`, servicio
     `http://backend:3000`.
   - El mismo hostname, path `socket.io/*`, servicio `http://backend:3000`.
   - El mismo hostname sin path, servicio `http://frontend:3000`.

Las rutas por path no eliminan el prefijo, por lo que `/api/v1/...` llega al
backend con la misma ruta.

## Preparacion en la VM

```bash
mkdir -p /opt/academia
cd /opt/academia
git clone <URL-PRIVADA-DEL-REPOSITORIO> .
cp deploy/.env.production.example deploy/.env.production
cp deploy/.env.tunnel.example deploy/.env.tunnel
chmod 600 deploy/.env.production deploy/.env.tunnel
# Completar secretos reales, dominio, SMTP y Google.
set -a; . deploy/.env.tunnel; set +a
docker compose --env-file deploy/.env.production \
  -f docker-compose.yml -f compose.production.yaml config --quiet
docker compose --env-file deploy/.env.production \
  -f docker-compose.yml -f compose.production.yaml up -d db minio
```

Para las actualizaciones automáticas, instalar también en esta VM el runner
self-hosted de GitHub con la etiqueta `production`. El workflow de CD se
ejecuta localmente en ese runner y solo necesita conexiones salientes hacia
GitHub y Cloudflare.

No publiques los puertos de PostgreSQL, MinIO, backend ni frontend. El acceso
administrativo de MinIO debe realizarse por SSH o Cloudflare Access restringido.

## Caché en borde (Cloudflare CDN Cache Rules)

El backend y el frontend ya envían cabeceras `Cache-Control` y
`CDN-Cache-Control` compatibles con Cloudflare:

- `/_next/static/*`, `/course-images/*`, `/landing/*`, `/branding/*`: estáticos públicos con caché larga en borde.
- `/api/v1/storage/public?ref=...`: imágenes públicas de MinIO con `CDN-Cache-Control: public, max-age=604800, stale-while-revalidate=86400` (7 días en borde).
- `/`, `/cursos`, `/programas/*`, `/cohorts/*`, `/terms`, `/privacy`: HTML público con `s-maxage=120, stale-while-revalidate=600` (2 min en borde, navegador siempre revalida).
- `/dashboard/*`, `/login`, `/checkout/*`, `/verify/*`, `/api/*` (salvo `/api/v1/storage/public`): `private, no-store` y `CDN-Cache-Control: no-store`.

Para que Cloudflare cachee las imágenes de MinIO y la portada pública sin tocar tu servidor, crea estas **2 Cache Rules** en **Cloudflare Dashboard → Caching → Cache Rules**:

### Regla 1 — Cachear imágenes públicas de MinIO
- **Nombre:** `VALTEKIA - Imágenes públicas MinIO`
- **When incoming requests match:** Custom filter expression:
  `(http.host eq "valtekia.com" and starts_with(http.request.uri.path, "/api/v1/storage/public"))`
- **Cache eligibility:** `Eligible for cache`
- **Edge TTL:** `Use cache-control header if present, bypass cache if not`
- **Browser TTL:** `Respect origin TTL`

### Regla 2 — Cachear portada y catálogo público (solo visitantes sin sesión)
- **Nombre:** `VALTEKIA - Web pública en borde`
- **When incoming requests match:** Custom filter expression:
  `(http.host eq "valtekia.com" and (http.request.uri.path in {"/" "/cursos" "/terms" "/privacy"} or starts_with(http.request.uri.path, "/programas/") or starts_with(http.request.uri.path, "/cohorts/")) and not http.cookie contains "access_token")`
- **Cache eligibility:** `Eligible for cache`
- **Edge TTL:** `Use cache-control header if present, bypass cache if not`
- **Browser TTL:** `Respect origin TTL`

> **Nota:** Las rutas `/dashboard/*`, `/login`, `/register`, `/checkout/*` y el resto de `/api/*` quedan automáticamente fuera de caché (`DYNAMIC` / `BYPASS`). Si haces un cambio urgente en la portada y no quieres esperar 2 minutos, usa **Cloudflare → Caching → Configuration → Purge Everything**.
